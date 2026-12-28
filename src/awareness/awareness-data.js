export const SCENARIO_PRESETS = [
  {
    id: 'as-as',
    label: 'Both parents have Sickle Cell Trait (HbAS + HbAS)',
    parent1: 'HbAS (Trait)',
    parent2: 'HbAS (Trait)',
    outcomes: [
      { code: 'HbAA', pct: 25, label: 'Typical Haemoglobin (HbAA)', tone: 'healthy' },
      { code: 'HbAS', pct: 50, label: 'Sickle Cell Trait (HbAS)', tone: 'trait' },
      { code: 'HbSS', pct: 25, label: 'Sickle Cell Disease (HbSS)', tone: 'disease' },
    ],
  },
  {
    id: 'as-aa',
    label: 'One parent has Trait, one does not (HbAS + HbAA)',
    parent1: 'HbAS (Trait)',
    parent2: 'HbAA (Typical)',
    outcomes: [
      { code: 'HbAA', pct: 50, label: 'Typical Haemoglobin (HbAA)', tone: 'healthy' },
      { code: 'HbAS', pct: 50, label: 'Sickle Cell Trait (HbAS)', tone: 'trait' },
      { code: 'HbSS', pct: 0, label: 'Sickle Cell Disease (HbSS)', tone: 'neutral' },
    ],
  },
  {
    id: 'ss-aa',
    label: 'One parent has Disease, one does not (HbSS + HbAA)',
    parent1: 'HbSS (Disease)',
    parent2: 'HbAA (Typical)',
    outcomes: [
      { code: 'HbAA', pct: 0, label: 'Typical Haemoglobin (HbAA)', tone: 'neutral' },
      { code: 'HbAS', pct: 100, label: 'Sickle Cell Trait (HbAS)', tone: 'trait' },
      { code: 'HbSS', pct: 0, label: 'Sickle Cell Disease (HbSS)', tone: 'neutral' },
    ],
  },
  {
    id: 'ss-as',
    label: 'One parent has Disease, one has Trait (HbSS + HbAS)',
    parent1: 'HbSS (Disease)',
    parent2: 'HbAS (Trait)',
    outcomes: [
      { code: 'HbAA', pct: 0, label: 'Typical Haemoglobin (HbAA)', tone: 'neutral' },
      { code: 'HbAS', pct: 50, label: 'Sickle Cell Trait (HbAS)', tone: 'trait' },
      { code: 'HbSS', pct: 50, label: 'Sickle Cell Disease (HbSS)', tone: 'disease' },
    ],
  },
];

export const EDUCATIONAL_CARDS = [
  {
    id: 'normal-rbc',
    badge: '01',
    title: 'Normal Red Blood Cells',
    body: 'Normally round, soft and flexible disc-shaped cells that move easily through blood vessels to carry oxygen throughout the body.',
    accent: 'forest',
  },
  {
    id: 'sickle-rbc',
    badge: '02',
    title: 'Sickle-Shaped Red Blood Cells',
    body: 'Affected haemoglobin can cause some red blood cells to become stiff, sticky and curved like a sickle or crescent moon.',
    accent: 'crimson',
  },
  {
    id: 'body-impact',
    badge: '03',
    title: 'How It Affects the Body',
    body: 'Rigid cells can slow or block blood flow in small vessels, which may lead to painful episodes, lower red blood cell counts (anaemia) and reduced oxygen delivery.',
    accent: 'forest',
  },
];

export const TRAIT_POINTS = [
  'Usually occurs when a person inherits one HbS gene.',
  'Usually does not cause sickle cell disease.',
  'The person can pass the HbS gene to their children.',
];

export const DISEASE_POINTS = [
  'Occurs when a person inherits disease-causing haemoglobin variants.',
  'Can cause anaemia, pain and other complications.',
  'Requires appropriate medical care and follow-up.',
];

export const WARNING_SIGNS = [
  {
    icon: 'droplets',
    title: 'Anaemia and tiredness.',
    detail: 'Fewer healthy red blood cells mean less oxygen for daily energy, causing fatigue or pale skin.',
  },
  {
    icon: 'zap',
    title: 'Pain episodes.',
    detail: 'Blocked blood flow can trigger sudden or recurring pain in the chest, abdomen, arms, legs or joints.',
  },
  {
    icon: 'hand',
    title: 'Swelling of hands and feet.',
    detail: 'Small blood vessels in infants and young children can become blocked, causing painful swelling.',
  },
  {
    icon: 'shield',
    title: 'Frequent infections.',
    detail: 'Reduced spleen function can make children and adults more vulnerable to bacterial infections.',
  },
  {
    icon: 'eye',
    title: 'Jaundice.',
    detail: 'Faster breakdown of fragile red blood cells can cause yellowing of the eyes or skin.',
  },
  {
    icon: 'growth',
    title: 'Delayed growth in children.',
    detail: 'Lower oxygen delivery and extra energy demands can slow physical growth and development.',
  },
];

export const SCREENING_POINTS = [
  'Identifying people who may have sickle cell disease or trait.',
  'Connecting people with appropriate medical testing.',
  'Supporting genetic counselling.',
  'Encouraging early healthcare follow-up.',
];

export const SCREENING_JOURNEY = [
  { step: '01', title: 'Awareness', sub: 'Learn warning signs & family risk' },
  { step: '02', title: 'Screening', sub: 'Clinical blood-spot or solubility screen' },
  { step: '03', title: 'Confirmatory Testing', sub: 'HPLC or haemoglobin electrophoresis' },
  { step: '04', title: 'Medical Evaluation', sub: 'Doctor diagnosis & care plan' },
  { step: '05', title: 'Follow-up', sub: 'Regular check-ups & family support' },
];

export const CARE_PRACTICES = [
  {
    icon: 'clipboard',
    title: "Follow your doctor's treatment plan.",
    detail: 'Take prescribed medicines regularly and never stop or change treatment without medical advice.',
  },
  {
    icon: 'water',
    title: 'Stay hydrated.',
    detail: 'Drink plenty of clean water daily, especially during hot weather or physical activity.',
  },
  {
    icon: 'calendar',
    title: 'Attend regular health check-ups.',
    detail: 'Routine clinic visits allow doctors to monitor haemoglobin levels and prevent complications early.',
  },
  {
    icon: 'syringe',
    title: 'Follow recommended vaccination advice.',
    detail: 'Timely immunisations recommended by your doctor help protect against serious infections.',
  },
  {
    icon: 'heart',
    title: 'Seek medical care when unwell.',
    detail: 'Do not delay seeking care for fever, persistent pain, pale appearance or breathing discomfort.',
  },
  {
    icon: 'dna',
    title: 'Get appropriate genetic counselling.',
    detail: 'Qualified counselling helps individuals and families understand inheritance clearly and plan confidently.',
  },
];

export const MYTH_FACTS = [
  {
    id: 'contagious',
    myth: 'Sickle cell disease is contagious.',
    fact: 'It is an inherited genetic condition.',
  },
  {
    id: 'same',
    myth: 'Sickle cell trait and sickle cell disease are the same.',
    fact: 'They are different conditions.',
  },
  {
    id: 'adults',
    myth: 'Only adults can have sickle cell disease.',
    fact: 'It is inherited and can affect children.',
  },
  {
    id: 'lives',
    myth: 'People with sickle cell disease cannot live fulfilling lives.',
    fact: 'Appropriate medical care can help people manage the condition.',
  },
];

export const COMMUNITY_PROGRAMS = [
  {
    id: 'village-awareness',
    title: 'Village Awareness Programmes.',
    detail: 'Community meetings in Manyam villages help families understand sickle cell in clear, everyday language without stigma.',
    image: '/awareness/community-health-camp.webp',
    alt: 'Health worker and doctor leading an outdoor community awareness dialogue with villagers in the Manyam hills',
  },
  {
    id: 'asha-education',
    title: 'ASHA Worker Education.',
    detail: 'Supporting ASHA and village health workers with clear guidance to recognise warning signs and encourage screening referrals.',
    image: '/login/asha-village.webp',
    alt: 'Community ASHA health worker reviewing health records in a rural village setting',
  },
  {
    id: 'health-camps',
    title: 'Community Health Camps.',
    detail: 'Outreach camps bring initial screening tests, clinician consultation and laboratory follow-ups closer to remote hamlets.',
    image: '/login/doctor-clinic.jpg',
    alt: 'Doctor at a rural Primary Health Centre surrounded by green hills',
  },
  {
    id: 'family-counselling',
    title: 'Family Education and Counselling.',
    detail: 'Respectful genetic counselling supports parents, young adults and families with practical, culturally sensitive health knowledge.',
    image: '/landing/community-care.webp',
    alt: 'Doctor warmly speaking with a young community member during a family care consultation',
  },
];

export const FAQ_ITEMS = [
  {
    q: 'What causes sickle cell disease?',
    a: 'Sickle cell disease is caused by an inherited change in the gene that instructs the body how to make haemoglobin, the oxygen-carrying protein inside red blood cells.',
  },
  {
    q: 'Is sickle cell disease hereditary?',
    a: 'Yes. It is passed down from biological parents to children through genes. It is not infectious and cannot be caught from another person.',
  },
  {
    q: 'What is sickle cell trait?',
    a: 'A person with sickle cell trait inherits one haemoglobin S gene and usually one normal haemoglobin A gene. Most people with trait feel healthy and do not have sickle cell disease, though they can pass the gene to their children.',
  },
  {
    q: 'How is sickle cell disease diagnosed?',
    a: 'Simple blood screening tests identify potential cases, and doctors confirm the diagnosis using standard laboratory blood tests such as High-Performance Liquid Chromatography (HPLC) or haemoglobin electrophoresis.',
  },
  {
    q: 'Why is screening important?',
    a: 'Early screening helps identify individuals with sickle cell disease or trait before serious complications occur, connects families to confirmatory tests, and supports early treatment and genetic counselling.',
  },
  {
    q: 'Can sickle cell disease be managed?',
    a: 'Yes. While sickle cell disease is a lifelong condition, regular medical care, hydration, vaccinations, prescribed treatments and prompt attention when unwell can help reduce complications and improve quality of life.',
  },
  {
    q: 'Where can I get medical support?',
    a: 'Reach out to your local Primary Health Centre (PHC), nearest Government Community/District Hospital, or your village ASHA worker for screening, confirmatory testing and National Sickle Cell Anaemia Elimination Mission services.',
  },
];
