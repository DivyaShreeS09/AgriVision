const CropListing = require("../models/CropListing");
const { analyzeActivity } = require(
  "../services/marketplaceIntelligence"
);

exports.getActivity = async (req,res,next) => {
  try {
    const listings = await CropListing.find({
      farmerId: req.user.id,
      unit: "kg"
    })
      .select("cropName unit quantity status +orders")
      .sort({_id:-1})
      .limit(501)
      .lean();

    const data = analyzeActivity(
      listings.slice(0,500)
    );

    res.json({
      success: true,
      data: {
        ...data,
        listing_limit: 500,
        truncated: listings.length > 500
      }
    });
  } catch (error) {
    next(error);
  }
};
