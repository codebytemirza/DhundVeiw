export type Language = 'en' | 'ro' | 'ur';

export interface Translations {
  dir: 'ltr' | 'rtl';
  appName: string;
  tagline: string;
  // Disclaimer
  disclaimerTitle: string;
  disclaimerSubtitle: string;
  disclaimerPoints: string[];
  disclaimerAck: string;
  disclaimerAccept: string;
  // Start & errors
  startCamera: string;
  loadVideo: string;
  runTestScene: string;
  cameraHint: string;
  cameraDenied: string;
  cameraNotFound: string;
  cameraError: string;
  stopFeed: string;
  pause: string;
  resume: string;
  compare: string;
  comparingRaw: string;
  controls: string;
  close: string;
  offlineReady: string;
  offlineBanner: string;
  installApp: string;
  installIOS: string;
  installIOSTitle: string;
  installIOSBody1: string;
  installIOSBody2: string;
  // HUD
  fps: string;
  haze: string;
  hazeLow: string;
  hazeMedium: string;
  hazeHigh: string;
  aiBackend: string;
  aiNone: string;
  potholes: string;
  perfMode: string;
  cvLoading: string;
  cvReady: string;
  cvError: string;
  testPatternLabel: string;
  // Alerts
  alertPothole: string;
  alertVehicleClose: string;
  alertHeavyHaze: string;
  khaddaBadge: string;
  closeBadge: string;
  // Tabs
  tabFilters: string;
  tabPotholes: string;
  tabAI: string;
  tabAlerts: string;
  tabAbout: string;
  // Filters
  presets: string;
  presetDhund: string;
  presetDhuan: string;
  presetRaat: string;
  presetBarish: string;
  presetOff: string;
  autoMode: string;
  autoModeDesc: string;
  dehazeStrength: string;
  claheLocal: string;
  haloRefine: string;
  contrast: string;
  brightness: string;
  gamma: string;
  saturation: string;
  sharpen: string;
  fogLampTint: string;
  nightSmokeBoost: string;
  // Potholes
  potholeEnable: string;
  potholeNote: string;
  sensitivity: string;
  horizonHeight: string;
  roadWidth: string;
  cvResolution: string;
  rejectManholes: string;
  debugView: string;
  debugComposite: string;
  debugDarkness: string;
  debugEdges: string;
  debugOff: string;
  confirmFrames: string;
  // AI Model
  aiEnable: string;
  aiInputSize: string;
  aiConfidence: string;
  aiPickFile: string;
  aiFetchBundled: string;
  aiClearModel: string;
  aiNoModel: string;
  aiModelLoaded: string;
  aiLoading: string;
  aiLoadError: string;
  aiBundledMissing: string;
  aiDownloadSection: string;
  aiDownloadBtn: string;
  aiDownloading: string;
  aiSaveToDevice: string;
  aiCustomUrlLabel: string;
  aiCustomUrlPlaceholder: string;
  aiLoadBuiltIn: string;
  aiActiveBadge: string;
  aiCollisionWarning: string;
  aiCollisionAdvisory: string;
  aiClasses: string;
  aiCocoPreset: string;
  aiSaveClasses: string;
  // Alerts tab
  alertsMute: string;
  alertsVolume: string;
  alertsBeep: string;
  alertsSpeech: string;
  alertsVibrate: string;
  alertsCooldown: string;
  alertsHazeWarn: string;
  alertsTestPothole: string;
  alertsTestObject: string;
  alertsTestHaze: string;
  // About tab
  language: string;
  aboutSummary: string;
  aboutHeuristic: string;
  aboutLimitsTitle: string;
  aboutLimits: string[];
  resetDefaults: string;
  exportSettings: string;
  importSettings: string;
  importSuccess: string;
  importFailed: string;
  exportNote: string;
  reopenDisclaimer: string;
  cacheVendorStatus: string;
  precacheNow: string;
}

export const STRINGS: Record<Language, Translations> = {
  en: {
    dir: 'ltr',
    appName: 'DhundDrive',
    tagline: 'Fog & Smoke Driving Visibility Assistant',
    disclaimerTitle: 'Safety Notice Before You Drive',
    disclaimerSubtitle: 'Read and acknowledge before activating the camera.',
    disclaimerPoints: [
      'DhundDrive is an assistive visual aid only — it is NOT a certified ADAS or safety system.',
      'Classical pothole detection is heuristic: it can miss real potholes and trigger false alerts on shadows, tar patches, or puddles.',
      'Slow down significantly in fog, smoke, or rain. Never rely on your phone screen to replace watching the road.',
      'Always mount the phone securely on the dashboard. Never hold or adjust settings while driving.',
      'The developer assumes no responsibility for accidents, damage, or decisions made while using this app.',
    ],
    disclaimerAck: 'I understand these limits and will drive carefully.',
    disclaimerAccept: 'I Understand & Continue',
    startCamera: 'Start Rear Camera',
    loadVideo: 'Load Video File',
    runTestScene: 'Run Fog Test Pattern',
    cameraHint: 'Tap to start camera and unlock iOS/Android audio alerts.',
    cameraDenied: 'Camera permission was denied. Allow camera access in browser settings or use Load Video File.',
    cameraNotFound: 'No rear camera detected on this device. You can load a local road video or run the synthetic fog test pattern.',
    cameraError: 'Could not open the camera stream.',
    stopFeed: 'Stop',
    pause: 'Pause',
    resume: 'Resume',
    compare: 'Hold Raw',
    comparingRaw: 'RAW FEED',
    controls: 'Controls',
    close: 'Close',
    offlineReady: 'Offline cache ready',
    offlineBanner: 'Offline Mode — running locally from cache',
    installApp: 'Install App',
    installIOS: 'Add to Home Screen',
    installIOSTitle: 'Install on iPhone / iPad',
    installIOSBody1: '1. Tap the Share button in the Safari toolbar.',
    installIOSBody2: '2. Scroll down and tap Add to Home Screen.',
    fps: 'FPS',
    haze: 'Haze',
    hazeLow: 'Low',
    hazeMedium: 'Medium',
    hazeHigh: 'High',
    aiBackend: 'AI',
    aiNone: 'Off',
    potholes: 'Potholes',
    perfMode: 'Performance mode',
    cvLoading: 'Loading OpenCV',
    cvReady: 'CV Ready',
    cvError: 'CV Error',
    testPatternLabel: 'Synthetic Fog Test',
    alertPothole: 'Pothole ahead. Slow down.',
    alertVehicleClose: 'Object very close ahead!',
    alertHeavyHaze: 'Heavy fog detected. Drive with caution.',
    khaddaBadge: 'KHADDA',
    closeBadge: 'AAGE QAREEB!',
    tabFilters: 'Filters',
    tabPotholes: 'Potholes',
    tabAI: 'AI Model',
    tabAlerts: 'Alerts',
    tabAbout: 'About',
    presets: 'Weather Presets',
    presetDhund: 'Dhund (Fog)',
    presetDhuan: 'Dhuan (Smoke)',
    presetRaat: 'Raat (Night)',
    presetBarish: 'Barish (Rain)',
    presetOff: 'Off',
    autoMode: 'Auto haze tuning',
    autoModeDesc: 'Samples dark channel and contrast every 500 ms to adapt dehaze, contrast, and sharpening.',
    dehazeStrength: 'Dehaze (DCP)',
    claheLocal: 'Local contrast',
    haloRefine: 'Halo refinement',
    contrast: 'Contrast',
    brightness: 'Brightness',
    gamma: 'Gamma',
    saturation: 'Saturation',
    sharpen: 'Sharpening',
    fogLampTint: 'Warm fog-lamp tint',
    nightSmokeBoost: 'Night / smoke shadow lift',
    potholeEnable: 'Enable classical pothole detection',
    potholeNote: 'Heuristic OpenCV pipeline (no ML training). May miss potholes or flag dark shadows/patches. Tune sliders with Debug view on real roads.',
    sensitivity: 'Sensitivity',
    horizonHeight: 'Horizon height',
    roadWidth: 'Road ROI width',
    cvResolution: 'CV processing resolution',
    rejectManholes: 'Reject circular manhole covers',
    debugView: 'Debug overlay mode',
    debugComposite: 'Contours',
    debugDarkness: 'Darkness Map',
    debugEdges: 'Edge Map',
    debugOff: 'Off',
    confirmFrames: 'Temporal confirmation',
    aiEnable: 'Enable YOLO26 object detection',
    aiInputSize: 'Model input size',
    aiConfidence: 'Confidence threshold',
    aiPickFile: 'Pick .onnx Model File',
    aiFetchBundled: 'Try /model.onnx',
    aiClearModel: 'Remove Stored Model',
    aiNoModel: 'No model loaded. Visibility filters and pothole detection still run offline.',
    aiModelLoaded: 'Stored offline model',
    aiLoading: 'Initializing ONNX Runtime...',
    aiLoadError: 'Could not load model',
    aiBundledMissing: 'No /model.onnx file found on this host.',
    aiDownloadSection: 'Built-in Model (Auto-saved Offline)',
    aiDownloadBtn: 'Download',
    aiDownloading: 'Downloading...',
    aiSaveToDevice: 'Save .onnx',
    aiCustomUrlLabel: 'Or download from direct .onnx URL',
    aiCustomUrlPlaceholder: 'https://.../yolo26n-fp16.onnx',
    aiLoadBuiltIn: 'Reload FP16',
    aiActiveBadge: 'Active',
    aiCollisionWarning: 'Forward-collision warning',
    aiCollisionAdvisory: 'Advisory only: triggers when a vehicle or person fills a large area or grows rapidly.',
    aiClasses: 'Class names (comma or newline separated)',
    aiCocoPreset: 'Load COCO Preset',
    aiSaveClasses: 'Apply Classes',
    alertsMute: 'Mute all alerts',
    alertsVolume: 'Alert volume',
    alertsBeep: 'Audio tones (WebAudio)',
    alertsSpeech: 'Voice warnings',
    alertsVibrate: 'Vibration (Android)',
    alertsCooldown: 'Cooldown',
    alertsHazeWarn: 'Warn on heavy haze',
    alertsTestPothole: 'Test Pothole',
    alertsTestObject: 'Test Object',
    alertsTestHaze: 'Test Haze',
    language: 'Language',
    aboutSummary: '100% client-side, offline-capable fog and smoke driving assistant built with raw WebGL shaders, self-hosted OpenCV.js, and optional local YOLO26 ONNX inference.',
    aboutHeuristic: 'Be aware: pothole detection uses classical computer vision cues (darkness vs surrounding ring, irregular Canny rim, perspective area, temporal IoU tracking). Always tune for your camera angle and road surface.',
    aboutLimitsTitle: 'Known browser limits',
    aboutLimits: [
      'iOS Safari has limited WebGPU support; ONNX Runtime falls back to single-threaded WASM automatically.',
      'Camera stops when the screen locks or the app moves to the background.',
      'Audio alerts require an initial user tap (handled by the Start buttons).',
      'Vibration API is unsupported on iOS Safari.',
    ],
    resetDefaults: 'Reset to Defaults',
    exportSettings: 'Export JSON',
    importSettings: 'Import JSON',
    importSuccess: 'Settings imported.',
    importFailed: 'Invalid settings JSON file.',
    exportNote: 'Settings are stored locally on this device. Export to back up your road calibration.',
    reopenDisclaimer: 'Show Safety Notice',
    cacheVendorStatus: 'Offline assets cached',
    precacheNow: 'Cache Offline Assets',
  },
  ro: {
    dir: 'ltr',
    appName: 'DhundDrive',
    tagline: 'Dhund aur Dhuan Driving Assistant',
    disclaimerTitle: 'Drive Karne Se Pehle Hifazati Hidayat',
    disclaimerSubtitle: 'Camera chalane se pehle parhein aur qabool karein.',
    disclaimerPoints: [
      'DhundDrive sirf madad ke liye visual aid hai — yeh certified ADAS ya safety system nahi hai.',
      'Pothole detection classical CV (andaze) par chalta hai: kuch khadde chhoot sakte hain ya saaye/paani par ghalat alert aa sakta hai.',
      'Dhund, dhuan ya barish mein gaari ahista chalayein. Sirf screen par bharosa na karein.',
      'Phone hamesha dashboard mount par lagayein. Drive karte waqt haath mein na pakrein.',
      'Kisi bhi hadse, nuqsan ya faisle ka zimmedar developer nahi hai.',
    ],
    disclaimerAck: 'Main in hudood ko samajhta/samajhti hoon aur ehtiyat se drive karunga/karungi.',
    disclaimerAccept: 'Samajh Gaya — Aage Barhein',
    startCamera: 'Peeche Wala Camera Chalayein',
    loadVideo: 'Video File Kholein',
    runTestScene: 'Fog Test Pattern Chalayein',
    cameraHint: 'Camera aur audio alerts shuru karne ke liye button dabayein.',
    cameraDenied: 'Camera ki ijazat nahi mili. Browser settings mein allow karein ya Video File kholein.',
    cameraNotFound: 'Is device par rear camera nahi mila. Local road video kholein ya test pattern chalayein.',
    cameraError: 'Camera stream khul nahi saka.',
    stopFeed: 'Band',
    pause: 'Rokein',
    resume: 'Jari',
    compare: 'Asal Video',
    comparingRaw: 'ASAL FEED',
    controls: 'Controls',
    close: 'Band',
    offlineReady: 'Offline cache tayyar',
    offlineBanner: 'Offline Mode — cache se local chal raha hai',
    installApp: 'App Install Karein',
    installIOS: 'Home Screen par lagayein',
    installIOSTitle: 'iPhone / iPad par Install Karein',
    installIOSBody1: '1. Safari mein neeche Share button dabayein.',
    installIOSBody2: '2. Neeche scroll kar ke Add to Home Screen dabayein.',
    fps: 'FPS',
    haze: 'Dhund',
    hazeLow: 'Kam',
    hazeMedium: 'Darmiyani',
    hazeHigh: 'Zyada',
    aiBackend: 'AI',
    aiNone: 'Band',
    potholes: 'Khadde',
    perfMode: 'Performance mode',
    cvLoading: 'OpenCV load ho raha',
    cvReady: 'CV Tayyar',
    cvError: 'CV Kharab',
    testPatternLabel: 'Synthetic Fog Test',
    alertPothole: 'Aage khadda hai',
    alertVehicleClose: 'Gaari qareeb hai',
    alertHeavyHaze: 'Dhund bohat zyada, ehtiyat karein',
    khaddaBadge: 'KHADDA',
    closeBadge: 'AAGE QAREEB!',
    tabFilters: 'Filters',
    tabPotholes: 'Khadde',
    tabAI: 'AI Model',
    tabAlerts: 'Alerts',
    tabAbout: 'Maloomat',
    presets: 'Mausam Presets',
    presetDhund: 'Dhund',
    presetDhuan: 'Dhuan',
    presetRaat: 'Raat',
    presetBarish: 'Barish',
    presetOff: 'Band',
    autoMode: 'Auto dhund tuning',
    autoModeDesc: 'Har 500 ms baad dark channel aur contrast naap kar settings khud adjust karta hai.',
    dehazeStrength: 'Dehaze (DCP)',
    claheLocal: 'Local contrast',
    haloRefine: 'Halo safai',
    contrast: 'Contrast',
    brightness: 'Roshni',
    gamma: 'Gamma',
    saturation: 'Rang (Saturation)',
    sharpen: 'Tezi (Sharpen)',
    fogLampTint: 'Peela fog-lamp rang',
    nightSmokeBoost: 'Raat / dhuan shadow lift',
    potholeEnable: 'Classical khadda detection chalu karein',
    potholeNote: 'Yeh heuristic OpenCV pipeline hai (bina ML training). Saaye ya patch par ghalat alarm ho sakta hai. Debug view se tune karein.',
    sensitivity: 'Sensitivity',
    horizonHeight: 'Horizon oonchai',
    roadWidth: 'Sarak ki chaurai (ROI)',
    cvResolution: 'CV resolution',
    rejectManholes: 'Gol manhole covers ignore karein',
    debugView: 'Debug view',
    debugComposite: 'Contours',
    debugDarkness: 'Darkness Map',
    debugEdges: 'Edge Map',
    debugOff: 'Band',
    confirmFrames: 'Temporal tasdeeq',
    aiEnable: 'YOLO26 object detection chalu karein',
    aiInputSize: 'Model input size',
    aiConfidence: 'Confidence had',
    aiPickFile: '.onnx Model File Chunein',
    aiFetchBundled: '/model.onnx Check Karein',
    aiClearModel: 'Model Hatayein',
    aiNoModel: 'Koi model load nahi. Filters aur khadda detection bina AI ke bhi chalenge.',
    aiModelLoaded: 'Offline model mehfooz',
    aiLoading: 'ONNX Runtime shuru ho raha...',
    aiLoadError: 'Model load nahi hua',
    aiBundledMissing: 'Is host par /model.onnx nahi mili.',
    aiDownloadSection: 'Built-in Model (Khud Offline Save)',
    aiDownloadBtn: 'Download',
    aiDownloading: 'Download ho raha...',
    aiSaveToDevice: '.onnx Save Karein',
    aiCustomUrlLabel: 'Ya direct .onnx URL se download karein',
    aiCustomUrlPlaceholder: 'https://.../yolo26n-fp16.onnx',
    aiLoadBuiltIn: 'FP16 Reload Karein',
    aiActiveBadge: 'Active',
    aiCollisionWarning: 'Qareeb gaari alert',
    aiCollisionAdvisory: 'Sirf mashwara: jab gaari ya shakhs screen par bada dikhe ya tezi se qareeb aaye.',
    aiClasses: 'Class names (comma ya nayi line se)',
    aiCocoPreset: 'COCO Preset Lagayein',
    aiSaveClasses: 'Classes Lagayein',
    alertsMute: 'Sab alerts band (Mute)',
    alertsVolume: 'Awaz ki miqdar',
    alertsBeep: 'Beep awaz (WebAudio)',
    alertsSpeech: 'Boli hui hidayat',
    alertsVibrate: 'Vibration (Android)',
    alertsCooldown: 'Intezar (Cooldown)',
    alertsHazeWarn: 'Zyada dhund par alert',
    alertsTestPothole: 'Khadda Test',
    alertsTestObject: 'Gaari Test',
    alertsTestHaze: 'Dhund Test',
    language: 'Zaban',
    aboutSummary: '100% client-side, offline fog aur smoke driving assistant: raw WebGL shaders, self-hosted OpenCV.js aur optional YOLO26 ONNX.',
    aboutHeuristic: 'Yaad rakhein: khadda detection classical computer vision andaze par mabni hai. Apne camera angle ke hisaab se sliders set karein.',
    aboutLimitsTitle: 'Browser ki hudood',
    aboutLimits: [
      'iOS Safari par WebGPU mehdood hai; ONNX Runtime khud single-threaded WASM par chalega.',
      'Screen lock ya app background hone par camera ruk jata hai.',
      'Awaz shuru karne ke liye pehle screen tap zaroori hai.',
      'iOS Safari par vibration kaam nahi karti.',
    ],
    resetDefaults: 'Defaults Par Wapas',
    exportSettings: 'JSON Export',
    importSettings: 'JSON Import',
    importSuccess: 'Settings import ho gayin.',
    importFailed: 'JSON file ghalat hai.',
    exportNote: 'Settings sirf is phone par save hoti hain.',
    reopenDisclaimer: 'Hifazati Hidayat Dekhein',
    cacheVendorStatus: 'Offline files cached',
    precacheNow: 'Offline Cache Karein',
  },
  ur: {
    dir: 'rtl',
    appName: 'دھند ڈرائیو',
    tagline: 'دھند اور دھوئیں میں ڈرائیونگ مددگار',
    disclaimerTitle: 'ڈرائیونگ سے پہلے حفاظتی انتباہ',
    disclaimerSubtitle: 'کیمرہ شروع کرنے سے پہلے پڑھیں اور قبول کریں۔',
    disclaimerPoints: [
      'دھند ڈرائیو صرف بصری مدد کے لیے ہے — یہ مستند حفاظتی یا ADAS سسٹم نہیں ہے۔',
      'گڑھوں کی نشاندہی کلاسیکل کمپیوٹر ویژن پر مبنی ہے: کچھ گڑھے چھوٹ سکتے ہیں یا سائے پر غلط الرٹ آ سکتا ہے۔',
      'دھند، دھوئیں یا بارش میں رفتار کم رکھیں۔ صرف موبائل اسکرین پر بھروسہ نہ کریں۔',
      'فون کو ہمیشہ ڈیش بورڈ پر مضبوطی سے لگائیں۔ ڈرائیونگ کے دوران ہاتھ میں نہ پکڑیں۔',
      'کسی بھی حادثے یا نقصان کا ذمہ دار ڈویلپر نہیں ہوگا۔',
    ],
    disclaimerAck: 'میں ان حدود کو سمجھتا ہوں اور احتیاط سے ڈرائیو کروں گا۔',
    disclaimerAccept: 'سمجھ گیا — آگے بڑھیں',
    startCamera: 'پچھلا کیمرہ شروع کریں',
    loadVideo: 'ویڈیو فائل کھولیں',
    runTestScene: 'دھند ٹیسٹ پیٹرن چلائیں',
    cameraHint: 'کیمرہ اور آڈیو الرٹ شروع کرنے کے لیے بٹن دبائیں۔',
    cameraDenied: 'کیمرے کی اجازت نہیں ملی۔ براؤزر سیٹنگز میں اجازت دیں یا ویڈیو فائل کھولیں۔',
    cameraNotFound: 'کیمرہ نہیں ملا۔ لوکل ویڈیو کھولیں یا ٹیسٹ پیٹرن چلائیں۔',
    cameraError: 'کیمرہ شروع نہیں ہو سکا۔',
    stopFeed: 'بند',
    pause: 'روکیں',
    resume: 'جاری',
    compare: 'اصل ویڈیو',
    comparingRaw: 'اصل تصویر',
    controls: 'سیٹنگز',
    close: 'بند',
    offlineReady: 'آف لائن کیش تیار',
    offlineBanner: 'آف لائن موڈ — مقامی کیش سے چل رہا ہے',
    installApp: 'ایپ انسٹال کریں',
    installIOS: 'ہوم اسکرین پر شامل کریں',
    installIOSTitle: 'آئی فون / آئی پیڈ پر انسٹال کریں',
    installIOSBody1: '1۔ سفاری میں شیئر بٹن دبائیں۔',
    installIOSBody2: '2۔ نیچے اسکرول کر کے Add to Home Screen دبائیں۔',
    fps: 'رفتار',
    haze: 'دھند',
    hazeLow: 'کم',
    hazeMedium: 'درمیانی',
    hazeHigh: 'زیادہ',
    aiBackend: 'AI',
    aiNone: 'بند',
    potholes: 'گڑھے',
    perfMode: 'کارکردگی موڈ',
    cvLoading: 'OpenCV لوڈ ہو رہا ہے',
    cvReady: 'CV تیار',
    cvError: 'CV خرابی',
    testPatternLabel: 'دھند ٹیسٹ پیٹرن',
    alertPothole: 'آگے گڑھا ہے، آہستہ کریں',
    alertVehicleClose: 'گاڑی بہت قریب ہے!',
    alertHeavyHaze: 'دھند بہت زیادہ ہے، احتیاط کریں',
    khaddaBadge: 'گڑھا',
    closeBadge: 'آگے قریب!',
    tabFilters: 'فلٹرز',
    tabPotholes: 'گڑھے',
    tabAI: 'AI ماڈل',
    tabAlerts: 'الرٹس',
    tabAbout: 'معلومات',
    presets: 'موسم کی ترتیبات',
    presetDhund: 'دھند',
    presetDhuan: 'دھواں',
    presetRaat: 'رات',
    presetBarish: 'بارش',
    presetOff: 'بند',
    autoMode: 'خودکار دھند ایڈجسٹمنٹ',
    autoModeDesc: 'ہر 500 ملی سیکنڈ بعد دھند کی سطح جانچ کر فلٹرز خودکار طور پر بدلتا ہے۔',
    dehazeStrength: 'دھند صاف کریں (DCP)',
    claheLocal: 'مقامی کنٹراسٹ',
    haloRefine: 'ہالو صفائی',
    contrast: 'کنٹراسٹ',
    brightness: 'روشنی',
    gamma: 'گیما',
    saturation: 'رنگ کی گہرائی',
    sharpen: 'تیزی',
    fogLampTint: 'زرد فوگ لیمپ رنگ',
    nightSmokeBoost: 'رات / دھواں روشنی',
    potholeEnable: 'گڑھوں کی نشاندہی آن کریں',
    potholeNote: 'یہ کلاسیکل OpenCV طریقہ ہے (بغیر ML ٹریننگ)۔ سائے پر غلط الرٹ ممکن ہے۔ ڈی بگ ویو سے درست کریں۔',
    sensitivity: 'حساسیت',
    horizonHeight: 'افق کی اونچائی',
    roadWidth: 'سڑک کی چوڑائی',
    cvResolution: 'CV ریزولوشن',
    rejectManholes: 'گول مین ہول کور نظرانداز کریں',
    debugView: 'ڈی بگ منظر',
    debugComposite: 'لکیریں',
    debugDarkness: 'اندھیرا نقشہ',
    debugEdges: 'کنارے',
    debugOff: 'بند',
    confirmFrames: 'تصدیقی فریمز',
    aiEnable: 'YOLO26 آبجیکٹ ڈیٹیکشن آن کریں',
    aiInputSize: 'ماڈل سائز',
    aiConfidence: 'یقین کی حد',
    aiPickFile: '.onnx ماڈل منتخب کریں',
    aiFetchBundled: '/model.onnx چیک کریں',
    aiClearModel: 'ماڈل ہٹائیں',
    aiNoModel: 'کوئی ماڈل لوڈ نہیں۔ فلٹرز اور گڑھوں کی نشاندہی پھر بھی کام کریں گے۔',
    aiModelLoaded: 'محفوظ شدہ آف لائن ماڈل',
    aiLoading: 'ONNX لوڈ ہو رہا ہے...',
    aiLoadError: 'ماڈل لوڈ نہ ہو سکا',
    aiBundledMissing: 'اس سرور پر /model.onnx نہیں ملا۔',
    aiDownloadSection: 'شامل ماڈل (خودکار آف لائن محفوظ)',
    aiDownloadBtn: 'ڈاؤن لوڈ',
    aiDownloading: 'ڈاؤن لوڈ ہو رہا ہے...',
    aiSaveToDevice: '.onnx محفوظ کریں',
    aiCustomUrlLabel: 'یا براہِ راست .onnx لنک سے ڈاؤن لوڈ کریں',
    aiCustomUrlPlaceholder: 'https://.../yolo26n-fp16.onnx',
    aiLoadBuiltIn: 'FP16 دوبارہ لوڈ کریں',
    aiActiveBadge: 'فعال',
    aiCollisionWarning: 'قریبی گاڑی کا انتباہ',
    aiCollisionAdvisory: 'صرف مشورہ: گاڑی یا شخص بڑا یا تیزی سے قریب ہونے پر الرٹ۔',
    aiClasses: 'کلاس کے نام (کوما یا نئی سطر سے)',
    aiCocoPreset: 'COCO نام لوڈ کریں',
    aiSaveClasses: 'نام محفوظ کریں',
    alertsMute: 'تمام الرٹس خاموش',
    alertsVolume: 'آواز کی سطح',
    alertsBeep: 'بیپ آواز',
    alertsSpeech: 'آواز میں انتباہ',
    alertsVibrate: 'وائبریشن (اینڈرائیڈ)',
    alertsCooldown: 'وقفہ',
    alertsHazeWarn: 'شدید دھند پر انتباہ',
    alertsTestPothole: 'گڑھا ٹیسٹ',
    alertsTestObject: 'گاڑی ٹیسٹ',
    alertsTestHaze: 'دھند ٹیسٹ',
    language: 'زبان',
    aboutSummary: 'مکمل طور پر آف لائن دھند اور دھوئیں کا ڈرائیونگ مددگار۔ WebGL شیڈرز، مقامی OpenCV.js اور اختیاری YOLO26 کے ساتھ۔',
    aboutHeuristic: 'نوٹ: گڑھوں کی نشاندہی کلاسیکل کمپیوٹر ویژن پر مبنی ہے۔ بہتر نتیجے کے لیے اپنے کیمرہ اینگل کے مطابق سیٹ کریں۔',
    aboutLimitsTitle: 'براؤزر کی حدود',
    aboutLimits: [
      'آئی فون سفاری میں WebGPU محدود ہے، اس لیے WASM خودکار چلے گا۔',
      'اسکرین لاک ہونے پر کیمرہ بند ہو جاتا ہے۔',
      'آڈیو کے لیے پہلا ٹیپ ضروری ہے۔',
      'آئی فون پر وائبریشن سپورٹ نہیں ہے۔',
    ],
    resetDefaults: 'ڈیفالٹ سیٹنگز',
    exportSettings: 'JSON برآمد',
    importSettings: 'JSON درآمد',
    importSuccess: 'سیٹنگز لوڈ ہو گئیں۔',
    importFailed: 'فائل درست نہیں ہے۔',
    exportNote: 'سیٹنگز صرف اسی فون پر محفوظ رہتی ہیں۔',
    reopenDisclaimer: 'حفاظتی انتباہ دیکھیں',
    cacheVendorStatus: 'آف لائن فائلیں محفوظ',
    precacheNow: 'آف لائن محفوظ کریں',
  },
};
