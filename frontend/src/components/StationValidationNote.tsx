import { useLanguage } from "@/components/providers/Language";

export default function StationValidationNote() {
  const { text } = useLanguage();
  return (
    <details className="text-sm">
      <summary className="min-h-11 cursor-pointer">
        {text(
          "What Chennai and Coimbatore station comparisons found",
          "சென்னை, கோயம்புத்தூர் வானிலை நிலைய ஒப்பீடுகளின் முடிவுகள்",
        )}
      </summary>
      <p>
        {text(
          "At Madras/Minambakkam, ERA5 monthly rainfall differed from the gauge by 53 mm on average in absolute terms (196 months, 1950–1969). In 2020–2024, ERA5 daily highs were 3.3 °C cooler and lows 1.7 °C warmer on average.",
          "மீனம்பாக்கம் நிலையத்தில் ERA5 மாத மழைக்கும் மழைமானிப் பதிவுக்கும் சராசரி முழுமையான வேறுபாடு 53 மி.மீ. (1950–1969 காலத்தில் 196 மாதங்கள்). 2020–2024 காலத்தில் ERA5 தினசரி அதிகபட்ச வெப்பம் சராசரியாக 3.3 °C குறைவாகவும் குறைந்தபட்சம் 1.7 °C அதிகமாகவும் இருந்தது.",
        )}
      </p>
      <p>
        {text(
          "At Coimbatore, the absolute monthly rainfall difference was also about 53 mm (239 months, 1950–1969). On average ERA5 estimated 35 mm more rain than the Coimbatore gauge and 22 mm less than the Chennai gauge. In 2020–2024, Coimbatore daily highs were 1.8 °C cooler and lows 0.7 °C warmer in ERA5.",
          "கோயம்புத்தூரிலும் மாத மழையின் சராசரி முழுமையான வேறுபாடு சுமார் 53 மி.மீ. (1950–1969 காலத்தில் 239 மாதங்கள்). மழைமானிப் பதிவுடன் ஒப்பிடுகையில், ERA5 மாத மழை கோயம்புத்தூரில் சராசரியாக 35 மி.மீ. அதிகமாகவும் சென்னையில் 22 மி.மீ. குறைவாகவும் இருந்தது. 2020–2024 காலத்தில் கோயம்புத்தூரின் ERA5 தினசரி அதிகபட்ச வெப்பம் சராசரியாக 1.8 °C குறைவாகவும் குறைந்தபட்சம் 0.7 °C அதிகமாகவும் இருந்தது.",
        )}
      </p>
      <p>
        {text(
          "The rainfall differences point in opposite directions at these two stations. Each comparison describes its own station and time period. Forecast accuracy at this farm remains unverified.",
          "மழை வேறுபாடுகள் இந்த இரண்டு நிலையங்களிலும் எதிர்த் திசைகளில் உள்ளன. ஒவ்வொரு ஒப்பீடும் அந்த நிலையத்துக்கும் காலத்துக்கும் உரியது. இந்த வயலுக்கான முன்னறிவிப்பின் துல்லியம் இன்னும் சரிபார்க்கப்படவில்லை.",
        )}
      </p>
    </details>
  );
}
