'use strict';
/**
 * Cox's Bazar District institutions used for the "start typing" suggestion lists.
 * Covers all upazilas: Sadar, Ramu, Chakaria, Pekua, Maheshkhali, Kutubdia, Ukhiya, Teknaf & Eidgaon.
 *   type: 'higher'  = university, medical college, polytechnic, law/nursing college
 *         'college' = degree / higher-secondary colleges & school-and-colleges
 *         'school'  = high schools & madrasahs
 */
const i = (type, en, bn) => ({ type, en, bn });

const INSTITUTIONS = [
  // ---- Universities, Medical, Polytechnic & Professional Institutes ----
  i('higher', 'Cox’s Bazar International University (CBIU)', 'কক্সবাজার ইন্টারন্যাশনাল ইউনিভার্সিটি'),
  i('higher', 'National University', 'জাতীয় বিশ্ববিদ্যালয়'),
  i('higher', 'Bangladesh Open University (BOU)', 'বাংলাদেশ উন্মুক্ত বিশ্ববিদ্যালয়'),
  i('higher', 'Cox’s Bazar Medical College', 'কক্সবাজার মেডিকেল কলেজ'),
  i('higher', 'Cox’s Bazar Polytechnic Institute', 'কক্সবাজার পলিটেকনিক ইনস্টিটিউট'),
  i('higher', 'Cox’s Bazar Law College', 'কক্সবাজার ল কলেজ'),
  i('higher', 'Cox’s Bazar Nursing and Midwifery College', 'কক্সবাজার নার্সিং ও মিডওয়াইফারি কলেজ'),
  i('higher', 'Cox’s Bazar Govt. Technical School & College', 'কক্সবাজার সরকারি টেকনিক্যাল স্কুল ও কলেজ'),
  i('higher', 'Teknaf Govt. Technical School & College', 'টেকনাফ সরকারি টেকনিক্যাল স্কুল ও কলেজ'),

  // ---- Colleges (Govt. & Non-Govt. across all Upazilas) ----
  // Cox's Bazar Sadar & Eidgaon
  i('college', 'Cox’s Bazar Govt. College', 'কক্সবাজার সরকারি কলেজ'),
  i('college', 'Cox’s Bazar Govt. Women College', 'কক্সবাজার সরকারি মহিলা কলেজ'),
  i('college', 'Cox’s Bazar City College', 'কক্সবাজার সিটি কলেজ'),
  i('college', 'Cox’s Bazar DC College', 'কক্সবাজার ডিসি কলেজ'),
  i('college', 'Cox’s Bazar Commerce College', 'কক্সবাজার কমার্স কলেজ'),
  i('college', 'Cox’s Bazar Harvard International College', 'কক্সবাজার হার্ভার্ড ইন্টারন্যাশনাল কলেজ'),
  i('college', 'Uttaran Model College', 'উত্তরণ মডেল কলেজ'),
  i('college', 'Eidgah Rashid Ahmed College', 'ঈদগাহ রশিদ আহমদ কলেজ'),
  i('college', 'Eidgah Farid Ahmed College', 'ঈদগাহ ফরিদ আহমদ কলেজ'),
  i('college', 'BIAM Laboratory School & College', 'বিয়াম ল্যাবরেটরি স্কুল অ্যান্ড কলেজ'),
  i('college', 'Baitush Sharaf Jabbaria Academy School & College', 'বায়তুশ শরফ জব্বারিয়া একাডেমি স্কুল অ্যান্ড কলেজ'),
  i('college', 'Cox’s Bazar Model School & College', 'কক্সবাজার মডেল স্কুল অ্যান্ড কলেজ'),
  i('college', 'Beach Public School & College', 'বিচ পাবলিক স্কুল অ্যান্ড কলেজ'),

  // Ramu Upazila
  i('college', 'Ramu Govt. College', 'রামু সরকারি কলেজ'),
  i('college', 'Ramu Cantonment Public School & College', 'রামু ক্যান্টনমেন্ট পাবলিক স্কুল ও কলেজ'),
  i('college', 'Ramu Cantonment English School & College', 'রামু ক্যান্টনমেন্ট ইংলিশ স্কুল অ্যান্ড কলেজ'),
  i('college', 'Shaheed Lt. Tanzim Cantonment Public School & College', 'শহীদ লেফটেন্যান্ট তানজিম ক্যান্টনমেন্ট পাবলিক স্কুল ও কলেজ'),

  // Chakaria & Pekua Upazila
  i('college', 'Chakaria Govt. College', 'চকরিয়া সরকারি কলেজ'),
  i('college', 'Chakaria Abashik Mohila College', 'চকরিয়া আবাসিক মহিলা কলেজ'),
  i('college', 'Chakaria City College', 'চকরিয়া সিটি কলেজ'),
  i('college', 'Chakaria Commerce College', 'চকরিয়া কমার্স কলেজ'),
  i('college', 'Dulahazara College', 'ডুলাহাজারা কলেজ'),
  i('college', 'Badarkhali Degree College', 'বদরখালী ডিগ্রি কলেজ'),
  i('college', 'Kaiyerbil High School & College', 'কাইয়ারবিল উচ্চ বিদ্যালয় ও কলেজ'),
  i('college', 'Shaheed Ziaur Rahman Upokulio College, Pekua', 'শহীদ জিয়াউর রহমান উপকূলীয় কলেজ, পেকুয়া'),
  i('college', 'Rajakhali Faizunnessa High School & College, Pekua', 'রাজাখালী ফয়জুন্নেছা উচ্চ বিদ্যালয় ও কলেজ, পেকুয়া'),

  // Maheshkhali & Kutubdia Upazila
  i('college', 'Maheshkhali Degree College', 'মহেশখালী ডিগ্রি কলেজ'),
  i('college', 'Maheshkhali Govt. Mohila College', 'মহেশখালী সরকারি মহিলা কলেজ'),
  i('college', 'Bangabandhu Mohila College, Maheshkhali', 'বঙ্গবন্ধু মহিলা কলেজ, মহেশখালী'),
  i('college', 'Hoanak College, Maheshkhali', 'হোয়ানক কলেজ, মহেশখালী'),
  i('college', 'Alamgir Farid Technical & BM College', 'আলমগীর ফরিদ কারিগরি ও বিএম কলেজ'),
  i('college', 'Kutubdia Govt. College', 'কুতুবদিয়া সরকারি কলেজ'),
  i('college', 'Kutubdia Mohila College', 'কুতুবদিয়া মহিলা কলেজ'),
  i('college', 'Dhurung Ideal High School & College, Kutubdia', 'ধুরুং আদর্শ উচ্চ বিদ্যালয় অ্যান্ড কলেজ, কুতুবদিয়া'),
  i('college', 'Kutubdia Model High School & College', 'কুতুবদিয়া মডেল উচ্চ বিদ্যালয় অ্যান্ড কলেজ'),

  // Ukhiya & Teknaf Upazila
  i('college', 'Ukhiya College', 'উখিয়া কলেজ'),
  i('college', 'Ukhiya Govt. Mohila College', 'উখিয়া সরকারি মহিলা কলেজ'),
  i('college', 'Bangamata Fazilatunnesa Mujib Women College, Ukhiya', 'বঙ্গমাতা ফজিলাতুন্নেছা মুজিব মহিলা কলেজ, উখিয়া'),
  i('college', 'Teknaf Govt. College', 'টেকনাফ সরকারি কলেজ'),
  i('college', 'Moin Uddin Memorial College, Teknaf', 'মঈন উদ্দীন মেমোরিয়াল কলেজ, টেকনাফ'),
  i('college', 'St. Martin BN Islamic School & College', 'সেন্টমার্টিন বিএন ইসলামিক স্কুল অ্যান্ড কলেজ'),

  // ---- High Schools & Madrasahs (All Upazilas) ----
  // Sadar & Eidgaon
  i('school', 'Cox’s Bazar Govt. High School', 'কক্সবাজার সরকারি উচ্চ বিদ্যালয়'),
  i('school', 'Cox’s Bazar Govt. Girls’ High School', 'কক্সবাজার সরকারি বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Poura Preparatory High School', 'পৌর প্রিপারেটরি উচ্চ বিদ্যালয়'),
  i('school', 'Cox’s Bazar Model High School', 'কক্সবাজার মডেল উচ্চ বিদ্যালয়'),
  i('school', 'Cox’s Bazar Saikat Girls’ High School', 'কক্সবাজার সৈকত বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'T.M.C Girls High School, Cox’s Bazar', 'টি.এম.সি. বালিকা উচ্চ বিদ্যালয়, কক্সবাজার'),
  i('school', 'Baitush Sharaf Jabbaria Academy, Cox’s Bazar', 'বায়তুশ শরফ জব্বারিয়া একাডেমি, কক্সবাজার'),
  i('school', 'BIAM Laboratory School, Cox’s Bazar', 'বিয়াম ল্যাবরেটরি স্কুল, কক্সবাজার'),
  i('school', 'Kishalaya Model High School', 'কিশলয় মডেল উচ্চ বিদ্যালয়'),
  i('school', 'Md. Elias Mia Chy. High School', 'মোঃ ইলিয়াস মিয়া চৌধুরী উচ্চ বিদ্যালয়'),
  i('school', 'Khurushkul High School', 'খুরুশকুল উচ্চ বিদ্যালয়'),
  i('school', 'Jhilongja High School', 'ঝিলংজা উচ্চ বিদ্যালয়'),
  i('school', 'PM Khali High School', 'পিএমখালী উচ্চ বিদ্যালয়'),
  i('school', 'Chowfaldandi Ideal High School', 'চৌফলদণ্ডী আদর্শ উচ্চ বিদ্যালয়'),
  i('school', 'Eidgah Ideal High School', 'ঈদগাঁও আদর্শ উচ্চ বিদ্যালয়'),
  i('school', 'Eidgah Model High School', 'ঈদগাঁও মডেল উচ্চ বিদ্যালয়'),
  i('school', 'Napitkhali Secondary School', 'নাপিতখালী মাধ্যমিক বিদ্যালয়'),
  i('school', 'Hashimia Kamil Madrasah, Cox’s Bazar', 'হাশেমিয়া কামিল মাদ্রাসা, কক্সবাজার'),
  i('school', 'Cox’s Bazar Islamia Mohila Kamil Madrasah', 'কক্সবাজার ইসলামিয়া মহিলা কামিল মাদ্রাসা'),
  i('school', 'Cox’s Bazar Adarsha Mohila Kamil Madrasah', 'কক্সবাজার আদর্শ মহিলা কামিল মাদ্রাসা'),

  // Ramu
  i('school', 'Ramu Khizari Govt. High School', 'রামু খিজারী সরকারি উচ্চ বিদ্যালয়'),
  i('school', 'Ramu Govt. Girls’ High School', 'রামু সরকারি বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Joarianala H.M. Sanchi High School', 'জোয়ারিয়ানালা এইচ.এম. সাঁচি উচ্চ বিদ্যালয়'),
  i('school', 'Joarianala Girls’ High School', 'জোয়ারিয়ানালা বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Garjania High School, Ramu', 'গর্জনিয়া উচ্চ বিদ্যালয়, রামু'),
  i('school', 'Panerchhara High School, Ramu', 'পানেরছড়া উচ্চ বিদ্যালয়, রামু'),

  // Chakaria & Pekua
  i('school', 'Chakaria Govt. High School', 'চকরিয়া সরকারি উচ্চ বিদ্যালয়'),
  i('school', 'Chakaria Govt. Girls’ High School', 'চকরিয়া সরকারি বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Chakaria Korak Biddyapith', 'চকরিয়া কোরক বিদ্যাপীঠ'),
  i('school', 'Chakaria Central High School', 'চকরিয়া কেন্দ্রীয় উচ্চ বিদ্যালয়'),
  i('school', 'Hosne Ara Girls’ High School, Chakaria', 'হোসনে আরা বালিকা উচ্চ বিদ্যালয়, চকরিয়া'),
  i('school', 'Harbang Union High School', 'হারবাং ইউনিয়ন উচ্চ বিদ্যালয়'),
  i('school', 'Dulahazara Multilateral High School', 'ডুলাহাজারা বহুমুখী উচ্চ বিদ্যালয়'),
  i('school', 'Khutakhali High School', 'খুটাখালী উচ্চ বিদ্যালয়'),
  i('school', 'Pekua Govt. Model GMC Institution', 'পেকুয়া সরকারি মডেল জিএমসি ইনস্টিটিউশন'),
  i('school', 'Shilkhali High School, Pekua', 'শিলখালী উচ্চ বিদ্যালয়, পেকুয়া'),
  i('school', 'Barabakia Adarsha High School, Pekua', 'বারবাকিয়া আদর্শ উচ্চ বিদ্যালয়, পেকুয়া'),

  // Maheshkhali & Kutubdia
  i('school', 'Maheshkhali Govt. Model High School', 'মহেশখালী সরকারি মডেল উচ্চ বিদ্যালয়'),
  i('school', 'Maheshkhali Govt. Girls’ High School', 'মহেশখালী সরকারি বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Bara Maheshkhali Girls’ High School', 'বড় মহেশখালী বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Matarbari High School', 'মাতারবাড়ী উচ্চ বিদ্যালয়'),
  i('school', 'Kalarmarchhara High School', 'কালারমারছড়া উচ্চ বিদ্যালয়'),
  i('school', 'Kutubdia Govt. Girls’ High School', 'কুতুবদিয়া সরকারি বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Baraghop Islamia Fazil Madrasah', 'বড়ঘোপ ইসলামিয়া ফাজিল মাদ্রাসা'),

  // Ukhiya & Teknaf
  i('school', 'Ukhiya Govt. High School', 'উখিয়া সরকারি উচ্চ বিদ্যালয়'),
  i('school', 'Palong Model High School, Ukhiya', 'পালং মডেল উচ্চ বিদ্যালয়, উখিয়া'),
  i('school', 'Jalia Palong High School', 'জালিয়া পালং উচ্চ বিদ্যালয়'),
  i('school', 'Bhalukia Palong High School', 'ভালুকিয়া পালং উচ্চ বিদ্যালয়'),
  i('school', 'Rumkha Palong High School', 'রুমখা পালং উচ্চ বিদ্যালয়'),
  i('school', 'Maricha Palong High School', 'মরিচা পালং উচ্চ বিদ্যালয়'),
  i('school', 'Kutupalong High School', 'কুতুপালং উচ্চ বিদ্যালয়'),
  i('school', 'Sonar Para High School, Ukhiya', 'সোনারপাড়া উচ্চ বিদ্যালয়, উখিয়া'),
  i('school', 'Abul Kashem Noor Jahan Chowdhury High School', 'আবুল কাশেম নূর জাহান চৌধুরী উচ্চ বিদ্যালয়'),
  i('school', 'Teknaf Model Pilot High School', 'টেকনাফ মডেল পাইলট উচ্চ বিদ্যালয়'),
  i('school', 'Teknaf Ejahar Govt. Girls’ High School', 'টেকনাফ এজাহার সরকারি বালিকা উচ্চ বিদ্যালয়'),
  i('school', 'Nhilla High School, Teknaf', 'হ্নীলা উচ্চ বিদ্যালয়, টেকনাফ'),
  i('school', 'Whykong Model High School, Teknaf', 'হোয়াইক্যং মডেল উচ্চ বিদ্যালয়, টেকনাফ'),
  i('school', 'Sabrang High School, Teknaf', 'সাবরাং উচ্চ বিদ্যালয়, টেকনাফ'),
  i('school', 'Rangikhali Darul Ulum Kamil Madrasah', 'রঙ্গীখালী দারুল উলুম কামিল মাদ্রাসা'),
];

/** Suggestion names for the given types, in both languages (people type in either). */
function institutionNames(types) {
  const out = [];
  for (const x of INSTITUTIONS) {
    if (!types.includes(x.type)) continue;
    out.push(x.en);
    if (x.bn) out.push(x.bn);
  }
  return out;
}

module.exports = { INSTITUTIONS, institutionNames };
