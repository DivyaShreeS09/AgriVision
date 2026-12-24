const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const Preview=require('../../models/SatellitePreview');
const {collectNext}=require('../../services/satelliteCollection');

assert.match(new URL(process.env.MONGO_URI).pathname,/^\/agrivision_test_[a-f0-9]{16}$/);
Preview.replaceOne=async()=>{
  process.send('preview-write');
  await new Promise(resolve=>setTimeout(resolve,10000));
  throw new Error('Test worker was not terminated as expected');
};
mongoose.connect(process.env.MONGO_URI).then(()=>collectNext(new Date(process.argv[2])))
  .finally(()=>mongoose.disconnect()).catch(()=>{process.exitCode=1;});
