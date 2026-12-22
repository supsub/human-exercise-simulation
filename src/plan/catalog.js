import { tr, t } from '../i18n.js';
// Katalog ćwiczeń do planu treningowego.
// muscles: udział mięśnia w ćwiczeniu – 1 = główny, 0.5–0.75 = pomocniczy, 0.25 = stabilizujący.
// "Efektywne serie" mięśnia = serie × udział (tak liczymy tygodniową objętość).
// animated: id ćwiczenia z animacją 3D w symulacji (jeśli jest).
// measure: jak mierzymy serię – 'reps' (powtórzenia, domyślnie) albo 'time' (sekundy, np. deska);
//   w planie pole `reps` pozycji treningu to „ilość na serię” w tej jednostce (powtórzenia albo sekundy).
// repsLabel: własna nazwa powtórzeń (np. kroki); amount: domyślna ilość na serię przy dodawaniu.

export const CATEGORIES = ['Klatka', 'Plecy', 'Barki', 'Ramiona', 'Nogi', 'Pośladki', 'Core'];

export const CATALOG = [
  // --- Klatka ---
  { id: 'pushup', name: 'Pompki', category: 'Klatka', equipment: 'masa ciała', animated: 'pushup',
    muscles: { pec_stern: 1, pec_clav: 0.75, triceps_lat: 0.75, triceps_long: 0.5, delt_ant: 0.75, serratus: 0.5, rectus_abdominis: 0.25, obliques: 0.25 } },
  { id: 'bench', name: 'Wyciskanie sztangi leżąc', category: 'Klatka', equipment: 'sztanga',
    muscles: { pec_stern: 1, pec_clav: 0.5, delt_ant: 0.75, triceps_lat: 0.75, triceps_long: 0.5, serratus: 0.25 } },
  { id: 'db_bench', name: 'Wyciskanie hantli na ławce płaskiej', category: 'Klatka', equipment: 'hantle',
    muscles: { pec_stern: 1, pec_clav: 0.5, delt_ant: 0.75, triceps_lat: 0.5, triceps_long: 0.25, serratus: 0.25 } },
  { id: 'incline_db', name: 'Wyciskanie hantli na skosie', category: 'Klatka', equipment: 'hantle',
    muscles: { pec_clav: 1, pec_stern: 0.5, delt_ant: 0.75, triceps_lat: 0.5, triceps_long: 0.25 } },
  { id: 'dips', name: 'Pompki na poręczach (dipy)', category: 'Klatka', equipment: 'poręcze',
    muscles: { triceps_lat: 1, triceps_long: 0.75, pec_stern: 0.75, delt_ant: 0.75 } },
  { id: 'fly', name: 'Rozpiętki z hantlami', category: 'Klatka', equipment: 'hantle',
    muscles: { pec_stern: 1, pec_clav: 0.75, delt_ant: 0.5, biceps: 0.25 } },
  { id: 'cable_fly', name: 'Rozpiętki na wyciągu', category: 'Klatka', equipment: 'wyciąg',
    muscles: { pec_stern: 1, pec_clav: 0.75, delt_ant: 0.5, serratus: 0.25, biceps: 0.25 } },
  { id: 'scap_pushup', name: 'Pompki łopatkowe (scapula push-up)', category: 'Klatka', equipment: 'masa ciała',
    muscles: { serratus: 1, pec_stern: 0.25, delt_ant: 0.25, rectus_abdominis: 0.25, trap_mid: 0.25 }, tags: 'zębaty łopatki serratus protrakcja' },

  // --- Plecy ---
  { id: 'pullup', name: 'Podciąganie na drążku', category: 'Plecy', equipment: 'drążek',
    muscles: { latissimus: 1, biceps: 0.75, brachialis: 0.75, brachioradialis: 0.5, trap_low: 0.5, trap_mid: 0.25, delt_post: 0.25, forearm_flex: 0.5, rectus_abdominis: 0.25 } },
  { id: 'lat_pulldown', name: 'Ściąganie drążka wyciągu', category: 'Plecy', equipment: 'wyciąg',
    muscles: { latissimus: 1, biceps: 0.5, brachialis: 0.5, trap_low: 0.5, delt_post: 0.25, forearm_flex: 0.25 } },
  { id: 'lat_pulldown_wide', name: 'Ściąganie drążka wyciągu (szeroki chwyt)', category: 'Plecy', equipment: 'wyciąg',
    muscles: { latissimus: 1, trap_low: 0.75, trap_mid: 0.5, delt_post: 0.5, brachialis: 0.5, biceps: 0.25, brachioradialis: 0.25 } },
  { id: 'row', name: 'Wiosłowanie sztangą', category: 'Plecy', equipment: 'sztanga',
    muscles: { trap_mid: 1, latissimus: 0.75, delt_post: 0.75, biceps: 0.5, brachialis: 0.5, erector_spinae: 0.5, trap_low: 0.25, brachioradialis: 0.25, forearm_flex: 0.25 } },
  { id: 'db_row', name: 'Wiosłowanie hantlem z podparciem (jednorącz)', category: 'Plecy', equipment: 'hantle',
    muscles: { latissimus: 1, trap_mid: 0.75, delt_post: 0.5, biceps: 0.5, brachialis: 0.5, obliques: 0.25 } },
  { id: 'cable_row', name: 'Wiosłowanie na wyciągu (siedząc)', category: 'Plecy', equipment: 'wyciąg',
    muscles: { latissimus: 1, trap_mid: 0.75, delt_post: 0.5, biceps: 0.5, brachialis: 0.5, brachioradialis: 0.25, erector_spinae: 0.25, trap_low: 0.25 } },
  { id: 'incline_row', name: 'Wiosłowanie hantlami na ławce skośnej', category: 'Plecy', equipment: 'hantle',
    muscles: { trap_mid: 1, latissimus: 0.75, delt_post: 0.75, trap_low: 0.5, biceps: 0.5, brachialis: 0.5 } },
  { id: 'face_pull', name: 'Face pull (przyciąganie liny do twarzy)', category: 'Plecy', equipment: 'wyciąg',
    muscles: { delt_post: 1, trap_mid: 0.75, trap_low: 0.5, delt_lat: 0.25 } },
  { id: 'shrug', name: 'Szrugsy (unoszenie barków)', category: 'Plecy', equipment: 'hantle',
    muscles: { trap_upper: 1, forearm_flex: 0.25 } },
  { id: 'back_ext', name: 'Wyprosty tułowia na ławce rzymskiej', category: 'Plecy', equipment: 'ławka',
    muscles: { erector_spinae: 1, glute_max: 0.75, biceps_femoris: 0.5, semitendinosus: 0.5 } },
  { id: 'chinup', name: 'Podciąganie podchwytem (chin-up)', category: 'Plecy', equipment: 'drążek',
    muscles: { latissimus: 1, biceps: 1, brachialis: 0.75, forearm_flex: 0.5, trap_low: 0.5, trap_mid: 0.25, brachioradialis: 0.25, pec_stern: 0.25, rectus_abdominis: 0.25 } },
  { id: 'inverted_row', name: 'Wiosłowanie odwrotne (australijskie)', category: 'Plecy', equipment: 'drążek',
    muscles: { trap_mid: 1, latissimus: 0.75, delt_post: 0.75, trap_low: 0.5, biceps: 0.5, brachialis: 0.5, rectus_abdominis: 0.25, glute_max: 0.25, erector_spinae: 0.25 } },

  // --- Barki ---
  { id: 'ohp', name: 'Wyciskanie sztangi nad głowę', category: 'Barki', equipment: 'sztanga',
    muscles: { delt_ant: 1, delt_lat: 0.75, triceps_lat: 0.75, triceps_long: 0.5, trap_upper: 0.5, serratus: 0.5, pec_clav: 0.25, rectus_abdominis: 0.25 } },
  { id: 'db_ohp', name: 'Wyciskanie hantli nad głowę', category: 'Barki', equipment: 'hantle',
    muscles: { delt_ant: 1, delt_lat: 0.75, triceps_lat: 0.5, triceps_long: 0.5, trap_upper: 0.5, serratus: 0.25, rectus_abdominis: 0.25 } },
  { id: 'lateral_raise', name: 'Unoszenie hantli bokiem', category: 'Barki', equipment: 'hantle',
    muscles: { delt_lat: 1, trap_upper: 0.5, delt_ant: 0.25 } },
  { id: 'reverse_fly', name: 'Odwrotne rozpiętki w opadzie', category: 'Barki', equipment: 'hantle',
    muscles: { delt_post: 1, trap_mid: 0.75, trap_low: 0.25 } },
  { id: 'y_raise', name: 'Unoszenie „Y” na ławce skośnej', category: 'Barki', equipment: 'hantle',
    muscles: { trap_low: 1, trap_mid: 0.75, delt_post: 0.5, delt_lat: 0.5, serratus: 0.25 }, tags: 'dolny czworoboczny łopatki y-raise' },

  // --- Ramiona ---
  { id: 'curl', name: 'Uginanie przedramion z hantlami', category: 'Ramiona', equipment: 'hantle', animated: 'curl',
    muscles: { biceps: 1, brachialis: 0.75, brachioradialis: 0.5, forearm_flex: 0.5, delt_ant: 0.1 } },
  { id: 'hammer', name: 'Uginanie młotkowe', category: 'Ramiona', equipment: 'hantle',
    muscles: { brachioradialis: 1, brachialis: 1, biceps: 0.5, forearm_ext: 0.25 } },
  { id: 'bb_curl', name: 'Uginanie ramion ze sztangą', category: 'Ramiona', equipment: 'sztanga',
    muscles: { biceps: 1, brachialis: 0.75, brachioradialis: 0.5, forearm_flex: 0.5, delt_ant: 0.1 } },
  { id: 'triceps_oh', name: 'Prostowanie ramion nad głową', category: 'Ramiona', equipment: 'hantle',
    muscles: { triceps_long: 1, triceps_lat: 0.5 } },
  { id: 'skull_crusher', name: 'Wyciskanie francuskie leżąc (skull crusher)', category: 'Ramiona', equipment: 'sztanga',
    muscles: { triceps_long: 1, triceps_lat: 0.75, forearm_flex: 0.25 } },
  { id: 'cg_bench', name: 'Wyciskanie sztangi wąskim chwytem', category: 'Ramiona', equipment: 'sztanga',
    muscles: { triceps_lat: 1, triceps_long: 0.75, pec_stern: 0.75, delt_ant: 0.75, pec_clav: 0.5 } },
  { id: 'pushdown', name: 'Prostowanie ramion na wyciągu', category: 'Ramiona', equipment: 'wyciąg',
    muscles: { triceps_lat: 1, triceps_long: 0.5, forearm_ext: 0.25 } },
  { id: 'wrist_curl', name: 'Uginanie nadgarstków', category: 'Ramiona', equipment: 'hantle',
    muscles: { forearm_flex: 1 } },
  { id: 'reverse_curl', name: 'Uginanie nachwytem (odwrotne)', category: 'Ramiona', equipment: 'sztanga',
    muscles: { brachioradialis: 1, forearm_ext: 1, brachialis: 0.75, biceps: 0.25 } },

  // --- Nogi ---
  { id: 'squat', name: 'Przysiad', category: 'Nogi', equipment: 'masa ciała', animated: 'squat',
    muscles: { vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1, rectus_femoris: 0.75, glute_max: 0.75, adductors: 0.5, erector_spinae: 0.25, soleus: 0.25, biceps_femoris: 0.25, semitendinosus: 0.25 } },
  { id: 'back_squat', name: 'Przysiad ze sztangą na plecach', category: 'Nogi', equipment: 'sztanga',
    muscles: { vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1, glute_max: 1, adductors: 0.75, rectus_femoris: 0.5, erector_spinae: 0.5, biceps_femoris: 0.25, semitendinosus: 0.25, soleus: 0.25, rectus_abdominis: 0.25, obliques: 0.25 } },
  { id: 'front_squat', name: 'Przysiad frontowy', category: 'Nogi', equipment: 'sztanga',
    muscles: { vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1, rectus_femoris: 0.5, glute_max: 0.5, adductors: 0.5, erector_spinae: 0.5, rectus_abdominis: 0.5, obliques: 0.25, trap_upper: 0.25 } },
  { id: 'goblet_squat', name: 'Goblet squat (przysiad z hantlem)', category: 'Nogi', equipment: 'hantle',
    muscles: { vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1, rectus_femoris: 0.5, glute_max: 0.75, adductors: 0.5, erector_spinae: 0.25, rectus_abdominis: 0.25, soleus: 0.25 } },
  { id: 'leg_press', name: 'Wypychanie nóg na suwnicy', category: 'Nogi', equipment: 'maszyna',
    muscles: { vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1, glute_max: 0.75, adductors: 0.5, rectus_femoris: 0.5, biceps_femoris: 0.25, semitendinosus: 0.25 } },
  { id: 'deadlift', name: 'Martwy ciąg', category: 'Nogi', equipment: 'sztanga',
    muscles: { glute_max: 1, erector_spinae: 1, biceps_femoris: 0.75, semitendinosus: 0.75, vastus_lateralis: 0.5, vastus_medialis: 0.5, vastus_intermedius: 0.5, adductors: 0.5, trap_upper: 0.5, forearm_flex: 0.75, latissimus: 0.25, trap_mid: 0.25, rectus_femoris: 0.25 } },
  { id: 'rdl', name: 'Rumuński martwy ciąg', category: 'Nogi', equipment: 'sztanga',
    muscles: { biceps_femoris: 1, semitendinosus: 1, glute_max: 0.75, erector_spinae: 0.75, adductors: 0.5, forearm_flex: 0.5 } },
  { id: 'db_rdl', name: 'Rumuński martwy ciąg z hantlami', category: 'Nogi', equipment: 'hantle',
    muscles: { biceps_femoris: 1, semitendinosus: 1, glute_max: 0.75, erector_spinae: 0.75, adductors: 0.5, forearm_flex: 0.5, trap_upper: 0.25 } },
  { id: 'lunge', name: 'Wykroki', category: 'Nogi', equipment: 'hantle',
    muscles: { vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1, glute_max: 1, rectus_femoris: 0.5, glute_med: 0.5, adductors: 0.5, biceps_femoris: 0.25, semitendinosus: 0.25 } },
  { id: 'bulgarian', name: 'Przysiad bułgarski', category: 'Nogi', equipment: 'hantle',
    muscles: { vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1, glute_max: 1, glute_med: 0.5, adductors: 0.5, rectus_femoris: 0.5, biceps_femoris: 0.25, semitendinosus: 0.25, obliques: 0.25 } },
  { id: 'leg_ext', name: 'Prostowanie nóg na maszynie', category: 'Nogi', equipment: 'maszyna',
    muscles: { rectus_femoris: 1, vastus_lateralis: 1, vastus_medialis: 1, vastus_intermedius: 1 } },
  { id: 'leg_curl', name: 'Uginanie nóg na maszynie leżąc', category: 'Nogi', equipment: 'maszyna',
    muscles: { biceps_femoris: 1, semitendinosus: 1, gastroc_med: 0.5, gastroc_lat: 0.5 } },
  { id: 'adductor', name: 'Przywodzenie nóg na maszynie', category: 'Nogi', equipment: 'maszyna',
    muscles: { adductors: 1 }, tags: 'przywodziciele biodro biodra hip adduction' },
  { id: 'abductor', name: 'Odwodzenie nóg na maszynie', category: 'Pośladki', equipment: 'maszyna',
    muscles: { glute_med: 1, glute_max: 0.5 }, tags: 'odwodziciele abduktory biodro biodra hip abduction' },
  { id: 'copenhagen', name: 'Deska kopenhaska', category: 'Nogi', equipment: 'ławka', measure: 'time', amount: 20,
    muscles: { adductors: 1, obliques: 0.75, glute_med: 0.5, rectus_abdominis: 0.25 }, tags: 'przywodziciele pachwina copenhagen plank' },
  { id: 'calf_raise', name: 'Wspięcia na palce stojąc', category: 'Nogi', equipment: 'masa ciała',
    muscles: { gastroc_med: 1, gastroc_lat: 1, soleus: 0.75 } },
  { id: 'sl_calf', name: 'Wspięcia na palce jednonóż z hantlem', category: 'Nogi', equipment: 'hantle',
    muscles: { gastroc_med: 1, gastroc_lat: 1, soleus: 0.75, glute_med: 0.25 }, tags: 'łydki łydka' },
  { id: 'seated_calf', name: 'Wspięcia na palce siedząc', category: 'Nogi', equipment: 'maszyna',
    muscles: { soleus: 1, gastroc_med: 0.25, gastroc_lat: 0.25 } },
  { id: 'tib_raise', name: 'Unoszenie palców stóp (tibialis raise)', category: 'Nogi', equipment: 'masa ciała',
    muscles: { tibialis_ant: 1 } },
  { id: 'sl_tib', name: 'Unoszenie palców stopy na jednej nodze', category: 'Nogi', equipment: 'masa ciała',
    muscles: { tibialis_ant: 1, glute_med: 0.25 }, tags: 'unoszenie palców stóp jednonóż piszczelowy single leg tibialis raise' },

  // --- Pośladki ---
  { id: 'hip_thrust', name: 'Hip thrust (wypychanie bioder)', category: 'Pośladki', equipment: 'sztanga',
    muscles: { glute_max: 1, glute_med: 0.5, biceps_femoris: 0.5, semitendinosus: 0.5, adductors: 0.25 } },
  { id: 'band_walk', name: 'Chodzenie bokiem z gumą', category: 'Pośladki', equipment: 'guma', repsLabel: 'kroków', amount: 12,
    muscles: { glute_med: 1, glute_max: 0.25 }, tags: 'odwodziciele abduktory biodro biodra hip abduction' },
  { id: 'glute_bridge', name: 'Mostek biodrowy (glute bridge)', category: 'Pośladki', equipment: 'masa ciała', amount: 15,
    muscles: { glute_max: 1, biceps_femoris: 0.5, semitendinosus: 0.5, glute_med: 0.25, erector_spinae: 0.25 } },

  // --- Core ---
  { id: 'plank', name: 'Deska (plank)', category: 'Core', equipment: 'masa ciała', measure: 'time', amount: 30,
    muscles: { rectus_abdominis: 1, obliques: 0.75, serratus: 0.25, delt_ant: 0.25, glute_max: 0.25, rectus_femoris: 0.25, iliopsoas: 0.25 } },
  { id: 'side_plank', name: 'Deska bokiem', category: 'Core', equipment: 'masa ciała', measure: 'time', amount: 30,
    muscles: { obliques: 1, glute_med: 0.75, rectus_abdominis: 0.25, delt_lat: 0.25 } },
  { id: 'crunch', name: 'Spięcia brzucha', category: 'Core', equipment: 'masa ciała',
    muscles: { rectus_abdominis: 1, obliques: 0.5 } },
  { id: 'leg_raise', name: 'Unoszenie nóg w zwisie', category: 'Core', equipment: 'drążek',
    muscles: { iliopsoas: 1, rectus_abdominis: 1, obliques: 0.5, rectus_femoris: 0.5, forearm_flex: 0.5, latissimus: 0.25 } },
  { id: 'pallof', name: 'Pallof press (antyrotacja na wyciągu)', category: 'Core', equipment: 'wyciąg',
    muscles: { obliques: 1, rectus_abdominis: 0.75, glute_med: 0.25, delt_ant: 0.25, serratus: 0.25 }, tags: 'skośne antyrotacja' },
  { id: 'woodchop', name: 'Drwal na wyciągu (cable woodchop)', category: 'Core', equipment: 'wyciąg',
    muscles: { obliques: 1, rectus_abdominis: 0.5, delt_ant: 0.25, glute_max: 0.25, latissimus: 0.25 }, tags: 'skośne rotacja' },
  { id: 'farmer', name: 'Spacer farmera', category: 'Core', equipment: 'hantle', measure: 'time', amount: 40,
    muscles: { forearm_flex: 1, trap_upper: 0.75, forearm_ext: 0.5, obliques: 0.5, rectus_abdominis: 0.25, glute_med: 0.25 } },
];

export const CATALOG_BY_ID = Object.fromEntries(CATALOG.map((e) => [e.id, e]));

// Krótkie opisy dla laika: jak wykonać i na co uważać (pokazywane w szczegółach ćwiczenia).
const INFO = {
  db_rdl: ['Z hantlami przed udami cofasz biodra i pochylasz się z prostymi plecami, hantle suną wzdłuż nóg, potem wracasz do wyprostu.', 'Hantle blisko nóg przez cały ruch, kolana lekko ugięte i nieruchome.'],
  db_bench: ['Leżąc na płaskiej ławce wypychasz hantle znad klatki w górę i opuszczasz je do boków klatki.', 'Hantle pozwalają na większy zakres ruchu niż sztanga – nie opuszczaj ich jednak niżej niż linia barków.'],
  cable_fly: ['Stojąc między wyciągami prowadzisz lekko ugięte ręce łukiem od boków do przodu, przed klatkę.', 'Łokcie cały czas lekko ugięte, ruch w barkach, nie w łokciach.'],
  lat_pulldown_wide: ['Siedząc przy wyciągu ściągasz szeroko chwycony drążek do górnej części klatki, łokcie idą w dół i na boki.', 'Nie ściągaj drążka za głowę – to obciąża barki.'],
  cable_row: ['Siedząc ze stopami opartymi o platformę przyciągasz uchwyt wyciągu do brzucha.', 'Tułów nieruchomy i wyprostowany – ciągnij łopatkami i łokciami, nie bujaj się.'],
  incline_row: ['Leżąc klatką na ławce ustawionej skośnie przyciągasz hantle do boków tułowia.', 'Ławka odciąża dolny odcinek pleców – skup się na ściąganiu łopatek.'],
  db_ohp: ['Stojąc lub siedząc wypychasz hantle znad barków nad głowę.', 'Napnij brzuch, nie odchylaj się do tyłu.'],
  front_squat: ['Przysiad ze sztangą trzymaną z przodu na barkach, łokcie wysoko.', 'Tułów zostaje bardziej pionowy niż w zwykłym przysiadzie – łokcie wysoko przez cały ruch.'],
  goblet_squat: ['Przysiad z hantlem trzymanym pionowo przy klatce.', 'Ciężar z przodu pomaga utrzymać wyprostowane plecy – dobry wybór na start.'],
  leg_press: ['Siedząc na suwnicy uginasz nogi, opuszczając platformę, i wypychasz ją z powrotem.', 'Nie prostuj kolan do końca na górze i nie odrywaj bioder od oparcia na dole.'],
  pushup: ['Podpór na dłoniach, ciało proste jak deska. Opuszczasz klatkę prawie do podłogi i wypychasz się w górę.', 'Nie pozwól biodrom opadać, łokcie prowadź blisko tułowia.'],
  bench: ['Leżąc na ławce opuszczasz sztangę do dolnej części klatki i wypychasz ją w górę.', 'Łopatki ściągnięte i wciśnięte w ławkę, stopy stabilnie na podłodze.'],
  incline_db: ['Na ławce ustawionej skośnie (ok. 30°) wypychasz hantle znad klatki w górę.', 'Zbyt stromy skos przerzuca pracę na barki.'],
  dips: ['W podporze na poręczach opuszczasz ciało, zginając łokcie, i wypychasz się w górę.', 'Nie schodź za nisko, jeśli czujesz ból z przodu barku.'],
  fly: ['Leżąc na ławce rozkładasz lekko ugięte ręce z hantlami na boki i łączysz je nad klatką.', 'Ruch kontrolowany, łokcie cały czas lekko ugięte.'],
  pullup: ['Wisząc na drążku podciągasz się, aż broda znajdzie się nad drążkiem.', 'Zacznij od ściągnięcia łopatek w dół, bez bujania.'],
  lat_pulldown: ['Siedząc przy wyciągu ściągasz drążek do górnej części klatki.', 'Nie odchylaj się mocno do tyłu i nie szarp.'],
  row: ['W pochyleniu z prostymi plecami przyciągasz sztangę do brzucha.', 'Plecy proste przez cały ruch – to najczęstszy błąd.'],
  db_row: ['Opierając się jedną ręką o ławkę przyciągasz hantel do biodra.', 'Ciągnij łokciem, nie przekręcaj tułowia.'],
  face_pull: ['Przyciągasz linę wyciągu do twarzy, rozchylając ręce na boki.', 'Lekki ciężar, nacisk na ściąganie łopatek – świetne dla zdrowia barków.'],
  shrug: ['Trzymając ciężar w dłoniach unosisz barki prosto w górę, do uszu.', 'Nie kręć barkami w kółko.'],
  back_ext: ['Na ławce rzymskiej opuszczasz tułów i prostujesz go do linii ciała.', 'Nie przeprostowuj pleców w górnej pozycji.'],
  ohp: ['Stojąc wypychasz sztangę lub hantle znad barków nad głowę.', 'Napnij brzuch i pośladki, żeby nie wyginać lędźwi.'],
  lateral_raise: ['Unosisz hantle bokiem do wysokości barków.', 'Lekki ciężar, bez bujania tułowiem.'],
  reverse_fly: ['W opadzie tułowia rozkładasz ręce z hantlami na boki.', 'Prowadź ruch tylną częścią barków, nie plecami.'],
  curl: ['Stojąc uginasz ręce w łokciach, unosząc hantle do barków.', 'Łokcie przy tułowiu, bez bujania.'],
  hammer: ['Uginasz ręce z hantlami trzymanymi jak młotek (kciuki w górę).', 'Mocno angażuje przedramię i mięsień ramienny.'],
  triceps_oh: ['Trzymając ciężar za głową prostujesz ręce w łokciach nad głowę.', 'Łokcie skierowane do przodu, nie na boki.'],
  pushdown: ['Przy wyciągu prostujesz ręce w łokciach, ściągając linkę lub drążek w dół.', 'Łokcie przyklejone do boków.'],
  wrist_curl: ['Z przedramieniem opartym o udo uginasz nadgarstek z ciężarem w górę.', 'Mały zakres i lekki ciężar wystarczą.'],
  reverse_curl: ['Uginasz ręce w łokciach, trzymając sztangę nachwytem (dłonie w dół).', 'Wzmacnia przedramiona i mięsień ramienno-promieniowy.'],
  squat: ['Stojąc schodzisz w dół, zginając biodra i kolana, i wstajesz.', 'Kolana w linii stóp, pięty na podłodze, plecy proste.'],
  deadlift: ['Podnosisz sztangę z podłogi do pełnego wyprostu, pchając nogami i prostując biodra.', 'Plecy proste, sztanga blisko nóg – technika ważniejsza niż ciężar.'],
  rdl: ['Z lekko ugiętymi kolanami pochylasz się, cofając biodra, i wracasz do wyprostu.', 'Czujesz rozciąganie tyłu uda – plecy cały czas proste.'],
  lunge: ['Robisz duży krok i opuszczasz tylne kolano w stronę podłogi, potem wracasz.', 'Przednie kolano nad stopą, tułów wyprostowany.'],
  leg_ext: ['Siedząc na maszynie prostujesz nogi w kolanach.', 'Izoluje przód uda, nie szarp ciężarem.'],
  leg_curl: ['Leżąc na maszynie uginasz nogi w kolanach, przyciągając wałek do pośladków.', 'Biodra przyciśnięte do ławki.'],
  adductor: ['Siedząc na maszynie zsuwasz rozchylone nogi do środka.', 'Ruch powolny, bez odbijania.'],
  abductor: ['Siedząc na maszynie rozpychasz kolana na boki, odwodząc nogi w biodrach.', 'Plecy oparte, ruch tylko w biodrach – powoli wracaj, nie pozwól ciężarowi zbić nóg.'],
  calf_raise: ['Stojąc wspinasz się na palce i powoli opuszczasz pięty.', 'Pełny zakres: od rozciągnięcia do pełnego wspięcia.'],
  seated_calf: ['Siedząc z ciężarem na kolanach unosisz pięty.', 'Przy ugiętych kolanach pracuje głównie mięsień płaszczkowaty.'],
  tib_raise: ['Opierając plecy o ścianę unosisz palce stóp, stojąc na piętach.', 'Wzmacnia przód podudzia, pomaga kolanom i kostkom.'],
  sl_tib: ['Opierając plecy o ścianę stoisz na jednej nodze i unosisz palce stopy, nie odrywając pięty od podłogi.', 'Im dalej stopa od ściany, tym trudniej. Zrób tyle samo powtórzeń na każdą nogę.'],
  hip_thrust: ['Oparty plecami o ławkę unosisz biodra z ciężarem do linii prostej.', 'Na górze mocno ściśnij pośladki, broda lekko w dół.'],
  band_walk: ['Z gumą nad kolanami idziesz w półprzysiadzie krokami w bok.', 'Kolana wypychaj na zewnątrz, nie pozwól im się schodzić.'],
  plank: ['Podpór na przedramionach, ciało proste od głowy do pięt – trzymasz pozycję.', 'Nie unoś bioder i nie pozwól im opadać.'],
  side_plank: ['Podpór bokiem na jednym przedramieniu, ciało w linii prostej.', 'Biodra wysoko, nie opadają do podłogi.'],
  crunch: ['Leżąc z ugiętymi nogami unosisz łopatki nad podłogę, spinając brzuch.', 'Nie ciągnij głowy rękami.'],
  leg_raise: ['Wisząc na drążku unosisz nogi przed siebie.', 'Bez bujania – trudniejsza wersja to proste nogi.'],
  farmer: ['Idziesz z ciężkimi hantlami w dłoniach, trzymając prostą sylwetkę.', 'Barki w dół, tułów nie przechyla się na boki.'],
  back_squat: ['Ze sztangą opartą na górnej części pleców schodzisz w przysiad, cofając biodra, i wstajesz.', 'Plecy proste, kolana nad palcami, pięty cały czas na podłodze.'],
  bb_curl: ['Stojąc uginasz ręce w łokciach, unosząc sztangę trzymaną podchwytem do klatki.', 'Łokcie przy bokach, tułów nieruchomy – bez bujania.'],
  chinup: ['Wisząc na drążku chwyconym podchwytem na szerokość barków podciągasz się, aż broda minie drążek.', 'Zacznij od ściągnięcia łopatek, schodź do pełnego wyprostu rąk.'],
  inverted_row: ['Leżąc pod nisko zawieszonym drążkiem przyciągasz klatkę do drążka, ciało proste jak deska.', 'Pięty na podłodze, biodra nie opadają; im bardziej poziomo, tym trudniej.'],
  skull_crusher: ['Leżąc na ławce opuszczasz sztangę zginając łokcie w stronę czoła, potem prostujesz ręce.', 'Ramiona nieruchome i skierowane lekko za głowę, ruch tylko w łokciach.'],
  cg_bench: ['Leżąc na ławce wyciskasz sztangę trzymaną na szerokość barków, łokcie blisko tułowia.', 'Nie za wąsko – dłonie mniej więcej pod barkami, inaczej cierpią nadgarstki.'],
  bulgarian: ['Tylna stopa na ławce, przednia przed tobą – opuszczasz biodra pionowo w dół i wstajesz.', 'Ciężar na przedniej nodze, kolano nad stopą, tułów lekko pochylony.'],
  scap_pushup: ['W podporze na prostych rękach opuszczasz klatkę między łopatki, a potem wypychasz plecy w górę.', 'Łokcie cały czas proste – ruch tylko w łopatkach.'],
  y_raise: ['Leżąc klatką na ławce skośnej unosisz proste ręce w górę i na boki, tworząc literę „Y”.', 'Lekkie hantle, kciuki do góry, łopatki ściągnięte w dół.'],
  pallof: ['Stojąc bokiem do wyciągu wypychasz uchwyt przed klatkę i nie pozwalasz, żeby lina obróciła tułów.', 'Biodra i barki cały czas przodem – opierasz się rotacji.'],
  woodchop: ['Stojąc bokiem do wyciągu ciągniesz uchwyt ukośnie z góry w dół przez tułów, obracając się w biodrach i tułowiu.', 'Ręce prawie proste, obrót zaczyna się od bioder i tułowia, nie z ramion.'],
  copenhagen: ['Leżąc bokiem opierasz górną nogę na ławce i unosisz biodra, trzymając ciało w linii.', 'Zacznij od podparcia kolana na ławce (łatwiej), potem stopy.'],
  sl_calf: ['Stojąc na jednej nodze na krawędzi stopnia z hantlem w ręce unosisz piętę jak najwyżej i opuszczasz ją poniżej stopnia.', 'Pełny zakres, przytrzymaj się wolną ręką ściany dla równowagi.'],
  glute_bridge: ['Leżąc na plecach z ugiętymi nogami unosisz biodra, aż ciało od kolan do barków będzie w linii.', 'Na górze ściśnij pośladki, nie wyginaj pleców w łuk.'],
};
for (const ex of CATALOG) [ex.how, ex.tip] = INFO[ex.id] ?? ['', ''];
// wersja językowa: nazwy i opisy (kategoria i sprzęt zostają po polsku – służą też jako klucze; tłumaczymy je przy wyświetlaniu)
for (const ex of CATALOG) tr(ex, 'name', 'how', 'tip', 'repsLabel');

// ---------- Jednostki serii ----------
export const measureOf = (ex) => ex?.measure ?? 'reps';
export const isTime = (ex) => measureOf(ex) === 'time';
export const defaultAmount = (ex) => ex?.amount ?? (isTime(ex) ? 30 : 10);
// zakres pola „ilość na serię”: sekundy co 5 do 10 min, powtórzenia 1–50 (kroki do 100)
export const amountRange = (ex) => (isTime(ex) ? { min: 5, max: 600, step: 5 } : { min: 1, max: ex?.repsLabel ? 100 : 50, step: 1 });
// „3 × 30 s”, „3 × 12 kroków”, „3 × 10”
export const fmtAmount = (ex, n) => (isTime(ex) ? `${n} s` : ex?.repsLabel ? `${n} ${ex.repsLabel}` : `${n}`);
export const fmtSets = (ex, it) => `${it.sets} × ${fmtAmount(ex, it.reps)}`;
// obciążenie (do zapisu treningu): 'kg' – ciężar zewnętrzny, 'body' – masa ciała (opcjonalnie dociążenie), 'none' – bez ciężaru
// bez przełącznika „+ Obciążenie” – tych ćwiczeń praktycznie się nie dociąża (guma, deska bokiem, unoszenie nóg w zwisie,
// unoszenie palców stóp – to wymaga specjalnego przyrządu; pompki łopatkowe, wiosłowanie odwrotne, deska kopenhaska,
// mostek biodrowy – ćwiczenia techniczne / z masą ciała, przy dociążeniu jest osobne ćwiczenie, np. hip thrust)
const NO_LOAD = new Set(['band_walk', 'side_plank', 'leg_raise', 'tib_raise', 'sl_tib', 'scap_pushup', 'inverted_row', 'copenhagen', 'glute_bridge']);
export const loadOf = (ex) => ex?.load ?? (NO_LOAD.has(ex?.id) ? 'none' : ['masa ciała', 'guma', 'drążek', 'poręcze', 'ławka'].includes(ex?.equipment) ? 'body' : 'kg');
// czego dotyczy wpisany ciężar: 'each' – każdy z dwóch hantli (wpisujemy wagę jednego), 'one' – jeden hantel,
// 'side' – każda strona wyciągu, 'total' – łącznie (sztanga z talerzami, stos maszyny, dociążenie)
const ONE_DB = new Set(['goblet_squat', 'db_row', 'triceps_oh', 'sl_calf']);
const KG_BASIS = { calf_raise: 'each', squat: 'one', cable_fly: 'side' };   // dociążenie hantlami / dwa stosy wyciągu
export const kgBasis = (ex) => (!ex || loadOf(ex) === 'none' ? null
  : KG_BASIS[ex.id] ?? (ex.equipment === 'hantle' ? (ONE_DB.has(ex.id) ? 'one' : 'each') : 'total'));
// jednostka przy liczbie w skrótach („20 kg/hantel”); przy jednym hantlu i łącznym ciężarze samo „kg”
export const kgUnit = (ex) => ({ each: t('kg/hantel'), side: t('kg/stronę') })[kgBasis(ex)] ?? 'kg';
// pełny opis: „na hantel (każdy z dwóch)”, „łącznie ze sztangą”…
export function kgBasisLabel(ex) {
  const b = kgBasis(ex);
  return b === 'each' ? t('na hantel (każdy z dwóch)') : b === 'one' ? t('jeden hantel') : b === 'side' ? t('na każdą stronę wyciągu')
    : b === 'total' ? (ex.equipment === 'sztanga' ? t('łącznie ze sztangą') : t('łącznie')) : '';
}
// jak dociążyć ćwiczenie z masą ciała – podpowiedź przy przełączniku „+ Obciążenie”
// (teksty: klucze słownika – t('talerz na plecach') itd.; lista dla tools/i18n-keys.mjs poniżej)
const ADD_LOAD = { pushup: 'talerz na plecach', dips: 'pas z obciążeniem', pullup: 'pas z obciążeniem', back_ext: 'talerz trzymany przy klatce',
  squat: 'hantel trzymany oburącz przy klatce', calf_raise: 'hantle w dłoniach', plank: 'talerz na plecach',
  crunch: 'talerz trzymany przy klatce' };
export const addLoadHint = (ex) => t(ADD_LOAD[ex?.id] ?? 'dodatkowy ciężar');

// Zamienniki: ćwiczenia angażujące te same mięśnie (podobieństwo kosinusowe wektorów udziału mięśni).
// Zwraca [{ ex, sim }] od najbardziej podobnego; pomija ćwiczenia, które z tym nie mają wiele wspólnego.
export function alternatives(ex, n = 6) {
  const norm = (m) => Math.sqrt(Object.values(m).reduce((a, v) => a + v * v, 0)) || 1;
  const a = ex.muscles, na = norm(a);
  return CATALOG.filter((x) => x.id !== ex.id)
    .map((x) => ({ ex: x, sim: Object.entries(x.muscles).reduce((s, [k, v]) => s + v * (a[k] ?? 0), 0) / (na * norm(x.muscles)) }))
    .filter((x) => x.sim >= 0.6).sort((p, q) => q.sim - p.sim).slice(0, n);
}
