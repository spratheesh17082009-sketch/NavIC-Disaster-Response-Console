export type LanguageCode = 'en' | 'hi' | 'ta';

export const TRANSLATIONS: Record<
  LanguageCode,
  {
    title: string;
    subtitle: string;
    liveMap: string;
    mapLegend: string;
    droneVideo: string;
    beforeAfter: string;
    before: string;
    after: string;
    accuracyTitle: string;
    navicTitle: string;
    edgePipeline: string;
    priorityTitle: string;
    agentsTitle: string;
    eventLog: string;
    detections: string;
    people: string;
    vehicles: string;
    buildings: string;
    damagedBuildings: string;
    floodExtent: string;
    highContrast: string;
    readAloud: string;
    pause: string;
    resume: string;
    exportGeoJson: string;
    exportCsv: string;
    runAiAssess: string;
    mapView: string;
    satView: string;
    sarView: string;
    grpDetected: string;
    grpWaterRoads: string;
    grpFacilities: string;
    grpResponse: string;
    personFound: string;
    vehicleFound: string;
    buildingLabel: string;
    damagedBuilding: string;
    floodWater: string;
    floodedRoad: string;
    openRoad: string;
    hospital: string;
    shelter: string;
    reliefBase: string;
    topZone: string;
    otherZone: string;
    suggestedRoute: string;
    droneFov: string;
  }
> = {
  en: {
    title: 'Agentic Disaster Assessment & Response',
    subtitle: 'NavIC regional navigation, open-source mapping, UAV georeferencing, and multi-agent emergency planning.',
    liveMap: 'Open-Source Live Map (NavIC Georeferenced)',
    mapLegend: 'Map Legend',
    droneVideo: 'Drone Video Feed (Annotated)',
    beforeAfter: 'Flood Extent: Before & After',
    before: 'Before',
    after: 'After',
    accuracyTitle: 'Georeferencing & NavIC Accuracy',
    navicTitle: 'NavIC (IRNSS) Regional Constellation',
    edgePipeline: 'Edge Inference Pipeline',
    priorityTitle: 'Priority Zones & Resource Plan',
    agentsTitle: 'Agentic AI Pipeline',
    eventLog: 'Mission Event Log',
    detections: 'Detections',
    people: 'People',
    vehicles: 'Vehicles',
    buildings: 'Buildings seen',
    damagedBuildings: 'Buildings damaged',
    floodExtent: 'Flood extent (km²)',
    highContrast: 'High contrast',
    readAloud: 'Read summary',
    pause: 'Pause',
    resume: 'Resume',
    exportGeoJson: 'Export GeoJSON',
    exportCsv: 'Export CSV',
    runAiAssess: 'Run AI Assessment',
    mapView: 'OpenStreetMap',
    satView: 'Satellite',
    sarView: 'Radar (SAR)',
    grpDetected: 'Found by Drone',
    grpWaterRoads: 'Water & Roads',
    grpFacilities: 'Critical Facilities',
    grpResponse: 'Response Plan',
    personFound: 'Person found',
    vehicleFound: 'Vehicle found',
    buildingLabel: 'Building',
    damagedBuilding: 'Damaged building',
    floodWater: 'Flood water',
    floodedRoad: 'Flooded road (avoid)',
    openRoad: 'Open arterial road',
    hospital: 'Hospital',
    shelter: 'Shelter',
    reliefBase: 'Relief base (dispatch)',
    topZone: 'Highest priority zone',
    otherZone: 'Monitored zone',
    suggestedRoute: 'NavIC response route',
    droneFov: 'UAV footprint & NavIC lock',
  },
  hi: {
    title: 'एजेंटिक आपदा आकलन और प्रतिक्रिया प्रणाली',
    subtitle: 'NavIC क्षेत्रीय नेविगेशन, ओपन-सोर्स मानचित्र, यूएवी जियोरेफरेंसिंग और आपातकालीन योजना।',
    liveMap: 'ओपन-सोर्स लाइव मानचित्र (NavIC)',
    mapLegend: 'मानचित्र संकेत',
    droneVideo: 'ड्रोन वीडियो फ़ीड (विश्लेषित)',
    beforeAfter: 'बाढ़ से पहले और बाद की स्थिति',
    before: 'पहले',
    after: 'बाद में',
    accuracyTitle: 'जियोरेफरेंसिंग और NavIC सटीकता',
    navicTitle: 'NavIC (IRNSS) क्षेत्रीय उपग्रह स्थिति',
    edgePipeline: 'एज इन्फरेंस पाइपलाइन',
    priorityTitle: 'प्राथमिकता वाले क्षेत्र और संसाधन योजना',
    agentsTitle: 'एआई एजेंट पाइपलाइन',
    eventLog: 'मिशन घटना लॉग',
    detections: 'पहचान',
    people: 'लोग',
    vehicles: 'वाहन',
    buildings: 'इमारतें',
    damagedBuildings: 'क्षतिग्रस्त इमारतें',
    floodExtent: 'बाढ़ क्षेत्र (वर्ग किमी)',
    highContrast: 'उच्च कंट्रास्ट',
    readAloud: 'सारांश सुनें',
    pause: 'रोकें',
    resume: 'जारी रखें',
    exportGeoJson: 'GeoJSON निर्यात',
    exportCsv: 'CSV निर्यात',
    runAiAssess: 'AI विश्लेषण चलाएँ',
    mapView: 'OpenStreetMap',
    satView: 'उपग्रह (Satellite)',
    sarView: 'रडार (SAR)',
    grpDetected: 'ड्रोन द्वारा खोजा गया',
    grpWaterRoads: 'पानी और सड़कें',
    grpFacilities: 'प्रमुख स्थान',
    grpResponse: 'राहत कार्य',
    personFound: 'व्यक्ति मिला',
    vehicleFound: 'वाहन मिला',
    buildingLabel: 'इमारत',
    damagedBuilding: 'क्षतिग्रस्त इमारत',
    floodWater: 'बाढ़ का पानी',
    floodedRoad: 'डूबी सड़क (बचें)',
    openRoad: 'खुली मुख्य सड़क',
    hospital: 'अस्पताल',
    shelter: 'आश्रय स्थल',
    reliefBase: 'राहत शिविर',
    topZone: 'सर्वोच्च प्राथमिकता क्षेत्र',
    otherZone: 'अन्य निगरानी क्षेत्र',
    suggestedRoute: 'NavIC सुझाया मार्ग',
    droneFov: 'ड्रोन दृश्य क्षेत्र',
  },
  ta: {
    title: 'AI பேரிடர் மதிப்பீடு மற்றும் மீட்பு அமைப்பு',
    subtitle: 'NavIC பிராந்திய வழிசெலுத்தல், திறந்த மூல வரைபடம், UAV புவி-குறிப்பிடல் மற்றும் மீட்பு திட்டம்.',
    liveMap: 'திறந்த மூல நேரலை வரைபடம் (NavIC)',
    mapLegend: 'வரைபட குறியீடுகள்',
    droneVideo: 'ட்ரோன் நேரலை வீடியோ',
    beforeAfter: 'வெள்ளத்திற்கு முன் மற்றும் பின்',
    before: 'முன்',
    after: 'பின்',
    accuracyTitle: 'புவி-குறிப்பிடல் மற்றும் NavIC துல்லியம்',
    navicTitle: 'NavIC (IRNSS) பிராந்திய செயற்கைக்கோள்',
    edgePipeline: 'எட்ஜ் பைப்லைன்',
    priorityTitle: 'முன்னுரிமைப் பகுதிகள் மற்றும் வளத் திட்டம்',
    agentsTitle: 'AI முகவர்கள்',
    eventLog: 'நிகழ்வுப் பதிவு',
    detections: 'கண்டறிதல்கள்',
    people: 'மக்கள்',
    vehicles: 'வாகனங்கள்',
    buildings: 'கட்டிடங்கள்',
    damagedBuildings: 'சேதமடைந்த கட்டிடங்கள்',
    floodExtent: 'வெள்ளப் பரப்பு (ச.கி.மீ)',
    highContrast: 'உயர் மாறுபாடு',
    readAloud: 'சுருக்கம் வாசி',
    pause: 'நிறுத்து',
    resume: 'தொடர்',
    exportGeoJson: 'GeoJSON பதிவிறக்கம்',
    exportCsv: 'CSV பதிவிறக்கம்',
    runAiAssess: 'AI மதிப்பீடு இயக்கு',
    mapView: 'OpenStreetMap',
    satView: 'செயற்கைக்கோள்',
    sarView: 'ரேடார் (SAR)',
    grpDetected: 'ட்ரோன் கண்டறிந்தவை',
    grpWaterRoads: 'நீர் மற்றும் சாலைகள்',
    grpFacilities: 'முக்கிய இடங்கள்',
    grpResponse: 'மீட்பு நடவடிக்கை',
    personFound: 'நபர் கண்டறியப்பட்டார்',
    vehicleFound: 'வாகனம் கண்டறியப்பட்டது',
    buildingLabel: 'கட்டிடம்',
    damagedBuilding: 'சேதமடைந்த கட்டிடம்',
    floodWater: 'வெள்ள நீர்',
    floodedRoad: 'மூழ்கிய சாலை',
    openRoad: 'திறந்த சாலை',
    hospital: 'மருத்துவமனை',
    shelter: 'தங்குமிடம்',
    reliefBase: 'நிவாரண முகாம்',
    topZone: 'முதல் முன்னுரிமைப் பகுதி',
    otherZone: 'கண்காணிப்புப் பகுதி',
    suggestedRoute: 'NavIC மீட்புப் பாதை',
    droneFov: 'ட்ரோன் கேமரா பார்வை',
  },
};
