const {z}=require('../middleware/validation');
const Observation=require('../models/Observation');
const SatellitePreview=require('../models/SatellitePreview');
const {intelligence}=require('./intelligenceService');

const stats = z.object({
  mean:z.number().nullable(), median:z.number().nullable(), min:z.number().nullable(), max:z.number().nullable(),
  p10:z.number().nullable().optional(), p90:z.number().nullable().optional(), stddev:z.number().nonnegative().nullable().optional(),
  valid_pixels:z.number().int().nonnegative(), valid_coverage:z.number().min(0).max(1),
}).strict();
const providerObservation = z.object({
  sensor:z.enum(['sentinel-2','landsat']), item_id:z.string().regex(/^[A-Za-z0-9_.-]{1,180}$/),
  provider:z.string().min(1).max(120), acquired_at:z.iso.datetime({offset:true}), processed_at:z.iso.datetime({offset:true}),
  resolution_m:z.number().positive().max(100), valid_coverage:z.number().min(0).max(1),
  quality_flags:z.array(z.string().max(80)).max(20),
  processing_method:z.string().max(100).optional(),
  collection:z.enum(['sentinel-2-c1-l2a','landsat-c2-l2']).optional(),
  scene_cloud_percent:z.number().min(0).max(100).nullable().optional(),
  farm_footprint_overlap:z.number().min(0).max(1).nullable().optional(),
  coverage_detail:z.object({
    field_pixels:z.number().int().nonnegative(),
    clear_pixel_coverage:z.number().min(0).max(1),
    rgb_valid_coverage:z.number().min(0).max(1),
    common_band_coverage:z.number().min(0).max(1),
  }).optional(),
  indices:z.object({NDVI:stats,NDWI:stats,NDMI:stats,NDBI:stats,EVI:stats,SAVI:stats}).strict(),
});
const layerNames=['RGB','NDVI','NDMI','NDWI','NDBI','EVI','SAVI','QUALITY'];
const spatialSchema=z.object({
  version:z.literal('web-mercator-nearest-v1'),
  crs:z.string().regex(/^EPSG:32[67][0-6][0-9]$/),affine:z.array(z.number()).length(6),
  display_crs:z.literal('EPSG:3857'),bounds:z.tuple([z.number(),z.number(),z.number(),z.number()]),
  width:z.number().int().min(1).max(192),height:z.number().int().min(1).max(192),
  source_width:z.number().int().positive(),source_height:z.number().int().positive(),
  native_band_m:z.object({red:z.number(),green:z.number(),blue:z.number(),nir:z.number(),swir16:z.number()}),
  layers:z.record(z.enum(layerNames),z.string().max(210000).regex(/^[A-Za-z0-9+/]+={0,2}$/)),
}).strict().refine(({bounds:[w,s,e,n]})=>w>=-180&&e<=180&&s>=-85.052&&n<=85.052&&w<e&&s<n);
const badPreview=()=>Object.assign(new Error('Invalid satellite preview'), {status:502});

function decodePreview(spatial) {
  const parsed=spatialSchema.safeParse(spatial);
  if (!parsed.success) throw badPreview();
  const {layers,...metadata}=parsed.data;
  const decoded={};
  for (const name of layerNames) {
    if (typeof layers[name]!=='string') throw badPreview();
    const bytes=Buffer.from(layers[name],'base64');
    if (bytes.length<57 || bytes.length>155000 ||
        bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' ||
        bytes.readUInt32BE(8)!==13 || bytes.toString('ascii',12,16)!=='IHDR' ||
        bytes.readUInt32BE(16)!==metadata.width || bytes.readUInt32BE(20)!==metadata.height ||
        bytes[24]!==8 || bytes[25]!==6) throw badPreview();
    decoded[name]=bytes;
  }
  return {layers:decoded,metadata};
}

function matchingPreview(observation, preview) {
  return !!preview && +new Date(preview.processedAt ?? preview.metadata?.processed_at) === +new Date(observation.processedAt);
}

async function completedSatelliteItems(farmId,sensor,ids) {
  const rows=await Observation.find({farmId,sensor,itemId:{$in:ids}})
    .select('itemId processedAt spatialState').lean();
  const previews=await SatellitePreview.find({farmId,_id:{$in:rows.map(row=>row._id)}})
    .select('processedAt metadata.processed_at').lean();
  const byId=new Map(previews.map(preview=>[String(preview._id),preview]));
  return rows.filter(row=>row.spatialState==='empty'||matchingPreview(row,byId.get(String(row._id))))
    .map(row=>row.itemId);
}

async function processSatellite(farm, selection, {requirePreview=false}={}) {
  const result = await intelligence('/satellite/process', {
    ...selection, include_spatial:true, geometry:farm.boundaries.toObject()
  });
  if (!result.indices) return result;
  const parsed = providerObservation.safeParse(result);
  const acquiredDay = parsed.success ? new Date(parsed.data.acquired_at).toISOString().slice(0,10) : null;
  if (!parsed.success || parsed.data.sensor !== selection.sensor || parsed.data.item_id !== selection.item_id ||
      Date.parse(parsed.data.acquired_at) > Date.now() ||
      acquiredDay < selection.start_date || acquiredDay > selection.end_date) {
    throw Object.assign(new Error('Invalid provider observation'), {status:502});
  }
  const expectedCollection = selection.sensor === 'sentinel-2'
    ? 'sentinel-2-c1-l2a' : 'landsat-c2-l2';

  const expectedMethod = selection.sensor === 'sentinel-2'
    ? 'sentinel-c1-nearest-v3' : 'nearest-per-index-v2';

  if (
    parsed.data.collection !== expectedCollection ||
    parsed.data.processing_method !== expectedMethod
  ) {
    throw Object.assign(
      new Error('Unexpected satellite processing provenance'),
      {status:502}
    );
  }

  const {spatial,...observationResult}=result;
  const preview=spatial===undefined ? null : decodePreview(spatial);
  const empty=parsed.data.coverage_detail?.field_pixels===0;
  if (requirePreview && !preview && !empty) throw badPreview();
  const identity={farmId:farm.id,sensor:result.sensor,itemId:result.item_id};
  const processedAt=new Date(result.processed_at);
  await Observation.init();
  const filter={...identity,processedAt:{$lte:processedAt}};
  const update={
    $set:{acquiredAt:result.acquired_at,processedAt,provider:result.provider,resolutionM:result.resolution_m,validCoverage:result.valid_coverage,qualityFlags:result.quality_flags,result:observationResult},
    ...(preview || empty ? {} : {$unset:{spatialState:1}})
  };
  if (preview || empty) update.$set.spatialState=preview?'expected':'empty';
  let observation;
  try {
    observation=await Observation.findOneAndUpdate(
      filter,update,
      {upsert:true,returnDocument:'after',runValidators:true}
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    observation=await Observation.findOneAndUpdate(filter,update,{returnDocument:'after',runValidators:true});
    if (!observation) {
      if (requirePreview && !(await completedSatelliteItems(farm.id,result.sensor,[result.item_id])).length)
        throw badPreview();
      return observationResult;
    }
  }
  if (preview) {
    const metadata={...preview.metadata,layers:layerNames,sensor:result.sensor,item_id:result.item_id,
      provider:result.provider,acquired_at:result.acquired_at,processed_at:result.processed_at,
      collection:parsed.data.collection,
      processing_method:parsed.data.processing_method,resolution_m:result.resolution_m,
      scene_cloud_percent:parsed.data.scene_cloud_percent,farm_footprint_overlap:parsed.data.farm_footprint_overlap,
      coverage_detail:parsed.data.coverage_detail,quality_flags:result.quality_flags,
      indices:parsed.data.indices};
    const previewFilter={_id:observation._id,$or:[
      {processedAt:{$lte:processedAt}},
      {processedAt:null,'metadata.processed_at':{$exists:false}},
      {processedAt:null,$expr:{$lte:[{$convert:{input:'$metadata.processed_at',to:'date',onError:null}},processedAt]}}
    ]};
    const record={_id:observation._id,farmId:farm.id,processedAt,metadata,layers:preview.layers};
    const updated=await SatellitePreview.replaceOne(previewFilter,record);
    if (!updated.matchedCount) {
      try {
        await SatellitePreview.create(record);
      } catch(error) {
        if(error.code!==11000)throw error;
        await SatellitePreview.replaceOne(previewFilter,record);
      }
    }
  }
  if (requirePreview && !(await completedSatelliteItems(farm.id,result.sensor,[result.item_id])).length)
    throw badPreview();
  if (result.valid_coverage>=0.5) {
    await require('./farmEvidenceEvents').recordEvent(farm.id,'satellite',[
      result.sensor,result.item_id,parsed.data.processing_method
    ],new Date(result.acquired_at));
  }
  return observationResult;
}
module.exports={processSatellite,layerNames,decodePreview,matchingPreview,completedSatelliteItems};
