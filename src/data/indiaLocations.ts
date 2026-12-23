export interface IndiaLocation {
  city: string;
  state: string;
  pinCode: string;
  aliases?: string[];
  officeName?: string;
  source?: 'builtin' | 'indiapost';
}

// Comprehensive directory covering all 28 Indian states & 8 union territories
// with primary Head Post Office 6-digit PIN codes for instant offline search.
export const INDIA_LOCATIONS: IndiaLocation[] = [
  // Andaman & Nicobar Islands
  { city: 'Port Blair', state: 'Andaman & Nicobar', pinCode: '744101', aliases: ['Sri Vijaya Puram'] },
  { city: 'Car Nicobar', state: 'Andaman & Nicobar', pinCode: '744301' },
  { city: 'Diglipur', state: 'Andaman & Nicobar', pinCode: '744202' },

  // Andhra Pradesh
  { city: 'Visakhapatnam', state: 'Andhra Pradesh', pinCode: '530001', aliases: ['Vizag'] },
  { city: 'Vijayawada', state: 'Andhra Pradesh', pinCode: '520001' },
  { city: 'Guntur', state: 'Andhra Pradesh', pinCode: '522001' },
  { city: 'Nellore', state: 'Andhra Pradesh', pinCode: '524001' },
  { city: 'Kurnool', state: 'Andhra Pradesh', pinCode: '518001' },
  { city: 'Tirupati', state: 'Andhra Pradesh', pinCode: '517501' },
  { city: 'Rajahmundry', state: 'Andhra Pradesh', pinCode: '533101', aliases: ['Rajamahendravaram'] },
  { city: 'Kakinada', state: 'Andhra Pradesh', pinCode: '533001' },
  { city: 'Kadapa', state: 'Andhra Pradesh', pinCode: '516001', aliases: ['Cuddapah'] },
  { city: 'Anantapur', state: 'Andhra Pradesh', pinCode: '515001' },
  { city: 'Eluru', state: 'Andhra Pradesh', pinCode: '534001' },
  { city: 'Ongole', state: 'Andhra Pradesh', pinCode: '523001' },
  { city: 'Vizianagaram', state: 'Andhra Pradesh', pinCode: '535001' },
  { city: 'Chittoor', state: 'Andhra Pradesh', pinCode: '517001' },
  { city: 'Srikakulam', state: 'Andhra Pradesh', pinCode: '532001' },
  { city: 'Machilipatnam', state: 'Andhra Pradesh', pinCode: '521001' },
  { city: 'Tenali', state: 'Andhra Pradesh', pinCode: '522201' },
  { city: 'Proddatur', state: 'Andhra Pradesh', pinCode: '516360' },
  { city: 'Amaravati', state: 'Andhra Pradesh', pinCode: '522020' },
  { city: 'Bhimavaram', state: 'Andhra Pradesh', pinCode: '534201' },
  { city: 'Hindupur', state: 'Andhra Pradesh', pinCode: '515201' },
  { city: 'Adoni', state: 'Andhra Pradesh', pinCode: '518301' },
  { city: 'Nandyal', state: 'Andhra Pradesh', pinCode: '518501' },

  // Arunachal Pradesh
  { city: 'Itanagar', state: 'Arunachal Pradesh', pinCode: '791111' },
  { city: 'Naharlagun', state: 'Arunachal Pradesh', pinCode: '791110' },
  { city: 'Pasighat', state: 'Arunachal Pradesh', pinCode: '791102' },
  { city: 'Tawang', state: 'Arunachal Pradesh', pinCode: '790104' },
  { city: 'Ziro', state: 'Arunachal Pradesh', pinCode: '791120' },
  { city: 'Bomdila', state: 'Arunachal Pradesh', pinCode: '790001' },

  // Assam
  { city: 'Guwahati', state: 'Assam', pinCode: '781001', aliases: ['Gauhati'] },
  { city: 'Silchar', state: 'Assam', pinCode: '788001' },
  { city: 'Dibrugarh', state: 'Assam', pinCode: '786001' },
  { city: 'Jorhat', state: 'Assam', pinCode: '785001' },
  { city: 'Nagaon', state: 'Assam', pinCode: '782001' },
  { city: 'Tinsukia', state: 'Assam', pinCode: '786125' },
  { city: 'Tezpur', state: 'Assam', pinCode: '784001' },
  { city: 'Bongaigaon', state: 'Assam', pinCode: '783380' },
  { city: 'Sivasagar', state: 'Assam', pinCode: '785640', aliases: ['Sibsagar'] },
  { city: 'Goalpara', state: 'Assam', pinCode: '783101' },
  { city: 'Dhubri', state: 'Assam', pinCode: '783301' },
  { city: 'Karimganj', state: 'Assam', pinCode: '788710' },
  { city: 'Dispur', state: 'Assam', pinCode: '781005' },
  { city: 'North Lakhimpur', state: 'Assam', pinCode: '787001' },

  // Bihar
  { city: 'Patna', state: 'Bihar', pinCode: '800001' },
  { city: 'Gaya', state: 'Bihar', pinCode: '823001' },
  { city: 'Bhagalpur', state: 'Bihar', pinCode: '812001' },
  { city: 'Muzaffarpur', state: 'Bihar', pinCode: '842001' },
  { city: 'Purnia', state: 'Bihar', pinCode: '854301', aliases: ['Purnea'] },
  { city: 'Darbhanga', state: 'Bihar', pinCode: '846004' },
  { city: 'Bihar Sharif', state: 'Bihar', pinCode: '803101' },
  { city: 'Arrah', state: 'Bihar', pinCode: '802301', aliases: ['Ara'] },
  { city: 'Begusarai', state: 'Bihar', pinCode: '851101' },
  { city: 'Katihar', state: 'Bihar', pinCode: '854105' },
  { city: 'Munger', state: 'Bihar', pinCode: '811201' },
  { city: 'Chhapra', state: 'Bihar', pinCode: '841301', aliases: ['Chapra'] },
  { city: 'Hajipur', state: 'Bihar', pinCode: '844101' },
  { city: 'Sasaram', state: 'Bihar', pinCode: '821115' },
  { city: 'Bettiah', state: 'Bihar', pinCode: '845438' },
  { city: 'Motihari', state: 'Bihar', pinCode: '845401' },
  { city: 'Saharsa', state: 'Bihar', pinCode: '852201' },
  { city: 'Siwan', state: 'Bihar', pinCode: '841226' },
  { city: 'Samastipur', state: 'Bihar', pinCode: '848101' },
  { city: 'Sitamarhi', state: 'Bihar', pinCode: '843302' },
  { city: 'Madhubani', state: 'Bihar', pinCode: '847211' },
  { city: 'Nawada', state: 'Bihar', pinCode: '805110' },
  { city: 'Kishanganj', state: 'Bihar', pinCode: '855107' },
  { city: 'Bodh Gaya', state: 'Bihar', pinCode: '824231' },

  // Chandigarh
  { city: 'Chandigarh', state: 'Chandigarh', pinCode: '160017' },

  // Chhattisgarh
  { city: 'Raipur', state: 'Chhattisgarh', pinCode: '492001' },
  { city: 'Bhilai', state: 'Chhattisgarh', pinCode: '490001' },
  { city: 'Bilaspur', state: 'Chhattisgarh', pinCode: '495001' },
  { city: 'Korba', state: 'Chhattisgarh', pinCode: '495677' },
  { city: 'Durg', state: 'Chhattisgarh', pinCode: '491001' },
  { city: 'Rajnandgaon', state: 'Chhattisgarh', pinCode: '491441' },
  { city: 'Jagdalpur', state: 'Chhattisgarh', pinCode: '494001' },
  { city: 'Ambikapur', state: 'Chhattisgarh', pinCode: '497001' },
  { city: 'Raigarh', state: 'Chhattisgarh', pinCode: '496001' },
  { city: 'Dhamtari', state: 'Chhattisgarh', pinCode: '493773' },

  // Dadra & Nagar Haveli and Daman & Diu
  { city: 'Daman', state: 'Daman & Diu', pinCode: '396210' },
  { city: 'Diu', state: 'Daman & Diu', pinCode: '362520' },
  { city: 'Silvassa', state: 'Dadra & Nagar Haveli', pinCode: '396230' },

  // Delhi
  { city: 'New Delhi', state: 'Delhi', pinCode: '110001', aliases: ['Delhi', 'NCR', 'Connaught Place'] },
  { city: 'Delhi Central', state: 'Delhi', pinCode: '110006', aliases: ['Old Delhi', 'Chandni Chowk'] },
  { city: 'South Delhi', state: 'Delhi', pinCode: '110016', aliases: ['Hauz Khas', 'Saket', 'Greater Kailash'] },
  { city: 'Dwarka', state: 'Delhi', pinCode: '110075', aliases: ['New Delhi'] },
  { city: 'Rohini', state: 'Delhi', pinCode: '110085', aliases: ['Delhi'] },
  { city: 'Pitampura', state: 'Delhi', pinCode: '110034', aliases: ['Delhi'] },
  { city: 'Karol Bagh', state: 'Delhi', pinCode: '110005', aliases: ['Delhi'] },
  { city: 'Janakpuri', state: 'Delhi', pinCode: '110058', aliases: ['Delhi'] },
  { city: 'Laxmi Nagar', state: 'Delhi', pinCode: '110092', aliases: ['East Delhi'] },
  { city: 'Vasant Kunj', state: 'Delhi', pinCode: '110070', aliases: ['Delhi'] },

  // Goa
  { city: 'Panaji', state: 'Goa', pinCode: '403001', aliases: ['Panjim'] },
  { city: 'Margao', state: 'Goa', pinCode: '403601', aliases: ['Madgaon'] },
  { city: 'Vasco da Gama', state: 'Goa', pinCode: '403802' },
  { city: 'Mapusa', state: 'Goa', pinCode: '403507' },
  { city: 'Ponda', state: 'Goa', pinCode: '403401' },

  // Gujarat
  { city: 'Ahmedabad', state: 'Gujarat', pinCode: '380001', aliases: ['Amdavad'] },
  { city: 'Surat', state: 'Gujarat', pinCode: '395001' },
  { city: 'Vadodara', state: 'Gujarat', pinCode: '390001', aliases: ['Baroda'] },
  { city: 'Rajkot', state: 'Gujarat', pinCode: '360001' },
  { city: 'Bhavnagar', state: 'Gujarat', pinCode: '364001' },
  { city: 'Jamnagar', state: 'Gujarat', pinCode: '361001' },
  { city: 'Gandhinagar', state: 'Gujarat', pinCode: '382010' },
  { city: 'Junagadh', state: 'Gujarat', pinCode: '362001' },
  { city: 'Anand', state: 'Gujarat', pinCode: '388001' },
  { city: 'Navsari', state: 'Gujarat', pinCode: '396445' },
  { city: 'Morbi', state: 'Gujarat', pinCode: '363641' },
  { city: 'Nadiad', state: 'Gujarat', pinCode: '387001' },
  { city: 'Surendranagar', state: 'Gujarat', pinCode: '363001' },
  { city: 'Bharuch', state: 'Gujarat', pinCode: '392001' },
  { city: 'Mehsana', state: 'Gujarat', pinCode: '384001' },
  { city: 'Bhuj', state: 'Gujarat', pinCode: '370001', aliases: ['Kutch'] },
  { city: 'Porbandar', state: 'Gujarat', pinCode: '360575' },
  { city: 'Vapi', state: 'Gujarat', pinCode: '396191' },
  { city: 'Valsad', state: 'Gujarat', pinCode: '396001' },
  { city: 'Gandhidham', state: 'Gujarat', pinCode: '370201' },
  { city: 'Palanpur', state: 'Gujarat', pinCode: '385001' },
  { city: 'Godhra', state: 'Gujarat', pinCode: '389001' },
  { city: 'Veraval', state: 'Gujarat', pinCode: '362265' },

  // Haryana
  { city: 'Gurugram', state: 'Haryana', pinCode: '122001', aliases: ['Gurgaon'] },
  { city: 'Faridabad', state: 'Haryana', pinCode: '121001' },
  { city: 'Panipat', state: 'Haryana', pinCode: '132103' },
  { city: 'Ambala', state: 'Haryana', pinCode: '134003', aliases: ['Ambala Cantt', 'Ambala City'] },
  { city: 'Karnal', state: 'Haryana', pinCode: '132001' },
  { city: 'Hisar', state: 'Haryana', pinCode: '125001', aliases: ['Hissar'] },
  { city: 'Rohtak', state: 'Haryana', pinCode: '124001' },
  { city: 'Sonipat', state: 'Haryana', pinCode: '131001' },
  { city: 'Panchkula', state: 'Haryana', pinCode: '134109' },
  { city: 'Yamunanagar', state: 'Haryana', pinCode: '135001' },
  { city: 'Bhiwani', state: 'Haryana', pinCode: '127021' },
  { city: 'Sirsa', state: 'Haryana', pinCode: '125055' },
  { city: 'Kurukshetra', state: 'Haryana', pinCode: '136118' },
  { city: 'Rewari', state: 'Haryana', pinCode: '123401' },
  { city: 'Bahadurgarh', state: 'Haryana', pinCode: '124507' },
  { city: 'Jind', state: 'Haryana', pinCode: '126102' },
  { city: 'Kaithal', state: 'Haryana', pinCode: '136027' },
  { city: 'Palwal', state: 'Haryana', pinCode: '121102' },
  { city: 'Jhajjar', state: 'Haryana', pinCode: '124103' },
  { city: 'Fatehabad', state: 'Haryana', pinCode: '125050' },

  // Himachal Pradesh
  { city: 'Shimla', state: 'Himachal Pradesh', pinCode: '171001' },
  { city: 'Dharamshala', state: 'Himachal Pradesh', pinCode: '176215' },
  { city: 'Solan', state: 'Himachal Pradesh', pinCode: '173212' },
  { city: 'Mandi', state: 'Himachal Pradesh', pinCode: '175001' },
  { city: 'Kullu', state: 'Himachal Pradesh', pinCode: '175101' },
  { city: 'Manali', state: 'Himachal Pradesh', pinCode: '175131' },
  { city: 'Baddi', state: 'Himachal Pradesh', pinCode: '173205' },
  { city: 'Hamirpur', state: 'Himachal Pradesh', pinCode: '177001' },
  { city: 'Una', state: 'Himachal Pradesh', pinCode: '174303' },
  { city: 'Bilaspur HP', state: 'Himachal Pradesh', pinCode: '174001', aliases: ['Bilaspur'] },
  { city: 'Kangra', state: 'Himachal Pradesh', pinCode: '176001' },
  { city: 'Chamba', state: 'Himachal Pradesh', pinCode: '176310' },
  { city: 'Palampur', state: 'Himachal Pradesh', pinCode: '176061' },
  { city: 'Nahan', state: 'Himachal Pradesh', pinCode: '173001' },
  { city: 'Dalhousie', state: 'Himachal Pradesh', pinCode: '176304' },

  // Jammu & Kashmir
  { city: 'Srinagar', state: 'Jammu & Kashmir', pinCode: '190001' },
  { city: 'Jammu', state: 'Jammu & Kashmir', pinCode: '180001' },
  { city: 'Anantnag', state: 'Jammu & Kashmir', pinCode: '192101' },
  { city: 'Baramulla', state: 'Jammu & Kashmir', pinCode: '193101' },
  { city: 'Udhampur', state: 'Jammu & Kashmir', pinCode: '182101' },
  { city: 'Kathua', state: 'Jammu & Kashmir', pinCode: '184101' },
  { city: 'Katra', state: 'Jammu & Kashmir', pinCode: '182301' },
  { city: 'Sopore', state: 'Jammu & Kashmir', pinCode: '193201' },
  { city: 'Rajouri', state: 'Jammu & Kashmir', pinCode: '185131' },
  { city: 'Pulwama', state: 'Jammu & Kashmir', pinCode: '192301' },

  // Jharkhand
  { city: 'Ranchi', state: 'Jharkhand', pinCode: '834001' },
  { city: 'Jamshedpur', state: 'Jharkhand', pinCode: '831001', aliases: ['Tatanagar'] },
  { city: 'Dhanbad', state: 'Jharkhand', pinCode: '826001' },
  { city: 'Bokaro Steel City', state: 'Jharkhand', pinCode: '827001', aliases: ['Bokaro'] },
  { city: 'Deoghar', state: 'Jharkhand', pinCode: '814112' },
  { city: 'Hazaribagh', state: 'Jharkhand', pinCode: '825301' },
  { city: 'Giridih', state: 'Jharkhand', pinCode: '815301' },
  { city: 'Ramgarh', state: 'Jharkhand', pinCode: '829122' },
  { city: 'Chaibasa', state: 'Jharkhand', pinCode: '833201' },
  { city: 'Dumka', state: 'Jharkhand', pinCode: '814101' },
  { city: 'Daltonganj', state: 'Jharkhand', pinCode: '822101', aliases: ['Medininagar'] },

  // Karnataka
  { city: 'Bengaluru', state: 'Karnataka', pinCode: '560001', aliases: ['Bangalore'] },
  { city: 'Mysuru', state: 'Karnataka', pinCode: '570001', aliases: ['Mysore'] },
  { city: 'Mangaluru', state: 'Karnataka', pinCode: '575001', aliases: ['Mangalore'] },
  { city: 'Hubballi', state: 'Karnataka', pinCode: '580020', aliases: ['Hubli'] },
  { city: 'Dharwad', state: 'Karnataka', pinCode: '580001' },
  { city: 'Belagavi', state: 'Karnataka', pinCode: '590001', aliases: ['Belgaum'] },
  { city: 'Kalaburagi', state: 'Karnataka', pinCode: '585101', aliases: ['Gulbarga'] },
  { city: 'Davanagere', state: 'Karnataka', pinCode: '577001' },
  { city: 'Ballari', state: 'Karnataka', pinCode: '583101', aliases: ['Bellary'] },
  { city: 'Vijayapura', state: 'Karnataka', pinCode: '586101', aliases: ['Bijapur'] },
  { city: 'Shivamogga', state: 'Karnataka', pinCode: '577201', aliases: ['Shimoga'] },
  { city: 'Tumakuru', state: 'Karnataka', pinCode: '572101', aliases: ['Tumkur'] },
  { city: 'Udupi', state: 'Karnataka', pinCode: '576101' },
  { city: 'Manipal', state: 'Karnataka', pinCode: '576104' },
  { city: 'Hassan', state: 'Karnataka', pinCode: '573201' },
  { city: 'Raichur', state: 'Karnataka', pinCode: '584101' },
  { city: 'Bidar', state: 'Karnataka', pinCode: '585401' },
  { city: 'Kolar', state: 'Karnataka', pinCode: '563101' },
  { city: 'Mandya', state: 'Karnataka', pinCode: '571401' },
  { city: 'Chikkamagaluru', state: 'Karnataka', pinCode: '577101', aliases: ['Chikmagalur'] },
  { city: 'Madikeri', state: 'Karnataka', pinCode: '571201', aliases: ['Coorg'] },
  { city: 'Hosapete', state: 'Karnataka', pinCode: '583201', aliases: ['Hospet'] },
  { city: 'Karwar', state: 'Karnataka', pinCode: '581301' },
  { city: 'Chitradurga', state: 'Karnataka', pinCode: '577501' },
  { city: 'Gadag', state: 'Karnataka', pinCode: '582101' },

  // Kerala
  { city: 'Thiruvananthapuram', state: 'Kerala', pinCode: '695001', aliases: ['Trivandrum'] },
  { city: 'Kochi', state: 'Kerala', pinCode: '682001', aliases: ['Cochin', 'Ernakulam'] },
  { city: 'Kozhikode', state: 'Kerala', pinCode: '673001', aliases: ['Calicut'] },
  { city: 'Thrissur', state: 'Kerala', pinCode: '680001', aliases: ['Trichur'] },
  { city: 'Kollam', state: 'Kerala', pinCode: '691001', aliases: ['Quilon'] },
  { city: 'Alappuzha', state: 'Kerala', pinCode: '688001', aliases: ['Alleppey'] },
  { city: 'Palakkad', state: 'Kerala', pinCode: '678001', aliases: ['Palghat'] },
  { city: 'Kannur', state: 'Kerala', pinCode: '670001', aliases: ['Cannanore'] },
  { city: 'Kottayam', state: 'Kerala', pinCode: '686001' },
  { city: 'Malappuram', state: 'Kerala', pinCode: '676505' },
  { city: 'Kasaragod', state: 'Kerala', pinCode: '671121' },
  { city: 'Pathanamthitta', state: 'Kerala', pinCode: '689645' },
  { city: 'Munnar', state: 'Kerala', pinCode: '685612' },
  { city: 'Thalassery', state: 'Kerala', pinCode: '670101' },

  // Ladakh
  { city: 'Leh', state: 'Ladakh', pinCode: '194101' },
  { city: 'Kargil', state: 'Ladakh', pinCode: '194103' },

  // Lakshadweep
  { city: 'Kavaratti', state: 'Lakshadweep', pinCode: '682555' },

  // Madhya Pradesh
  { city: 'Indore', state: 'Madhya Pradesh', pinCode: '452001' },
  { city: 'Bhopal', state: 'Madhya Pradesh', pinCode: '462001' },
  { city: 'Jabalpur', state: 'Madhya Pradesh', pinCode: '482001' },
  { city: 'Gwalior', state: 'Madhya Pradesh', pinCode: '474001' },
  { city: 'Ujjain', state: 'Madhya Pradesh', pinCode: '456001' },
  { city: 'Sagar', state: 'Madhya Pradesh', pinCode: '470001' },
  { city: 'Dewas', state: 'Madhya Pradesh', pinCode: '455001' },
  { city: 'Satna', state: 'Madhya Pradesh', pinCode: '485001' },
  { city: 'Ratlam', state: 'Madhya Pradesh', pinCode: '457001' },
  { city: 'Rewa', state: 'Madhya Pradesh', pinCode: '486001' },
  { city: 'Katni', state: 'Madhya Pradesh', pinCode: '483501' },
  { city: 'Singrauli', state: 'Madhya Pradesh', pinCode: '486889' },
  { city: 'Burhanpur', state: 'Madhya Pradesh', pinCode: '450331' },
  { city: 'Khandwa', state: 'Madhya Pradesh', pinCode: '450001' },
  { city: 'Morena', state: 'Madhya Pradesh', pinCode: '476001' },
  { city: 'Chhindwara', state: 'Madhya Pradesh', pinCode: '480001' },
  { city: 'Shivpuri', state: 'Madhya Pradesh', pinCode: '473551' },
  { city: 'Vidisha', state: 'Madhya Pradesh', pinCode: '464001' },
  { city: 'Mandsaur', state: 'Madhya Pradesh', pinCode: '458001' },
  { city: 'Khargone', state: 'Madhya Pradesh', pinCode: '451001' },
  { city: 'Neemuch', state: 'Madhya Pradesh', pinCode: '458441' },
  { city: 'Hoshangabad', state: 'Madhya Pradesh', pinCode: '461001', aliases: ['Narmadapuram'] },
  { city: 'Damoh', state: 'Madhya Pradesh', pinCode: '470661' },

  // Maharashtra
  { city: 'Mumbai', state: 'Maharashtra', pinCode: '400001', aliases: ['Bombay'] },
  { city: 'Pune', state: 'Maharashtra', pinCode: '411001', aliases: ['Poona'] },
  { city: 'Nagpur', state: 'Maharashtra', pinCode: '440001' },
  { city: 'Thane', state: 'Maharashtra', pinCode: '400601' },
  { city: 'Nashik', state: 'Maharashtra', pinCode: '422001', aliases: ['Nasik'] },
  { city: 'Navi Mumbai', state: 'Maharashtra', pinCode: '400703', aliases: ['Vashi', 'Kharghar'] },
  { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra', pinCode: '431001', aliases: ['Aurangabad'] },
  { city: 'Solapur', state: 'Maharashtra', pinCode: '413001' },
  { city: 'Kolhapur', state: 'Maharashtra', pinCode: '416001' },
  { city: 'Amravati', state: 'Maharashtra', pinCode: '444601' },
  { city: 'Nanded', state: 'Maharashtra', pinCode: '431601' },
  { city: 'Sangli', state: 'Maharashtra', pinCode: '416416' },
  { city: 'Jalgaon', state: 'Maharashtra', pinCode: '425001' },
  { city: 'Akola', state: 'Maharashtra', pinCode: '444001' },
  { city: 'Latur', state: 'Maharashtra', pinCode: '413512' },
  { city: 'Ahmednagar', state: 'Maharashtra', pinCode: '414001', aliases: ['Ahilyanagar'] },
  { city: 'Dhule', state: 'Maharashtra', pinCode: '424001' },
  { city: 'Chandrapur', state: 'Maharashtra', pinCode: '442401' },
  { city: 'Satara', state: 'Maharashtra', pinCode: '415001' },
  { city: 'Ratnagiri', state: 'Maharashtra', pinCode: '415612' },
  { city: 'Wardha', state: 'Maharashtra', pinCode: '442001' },
  { city: 'Yavatmal', state: 'Maharashtra', pinCode: '445001' },
  { city: 'Panvel', state: 'Maharashtra', pinCode: '410206' },
  { city: 'Kalyan', state: 'Maharashtra', pinCode: '421301' },
  { city: 'Vasai', state: 'Maharashtra', pinCode: '401201', aliases: ['Virar'] },
  { city: 'Pimpri-Chinchwad', state: 'Maharashtra', pinCode: '411018', aliases: ['Pimpri', 'Chinchwad'] },
  { city: 'Bhiwandi', state: 'Maharashtra', pinCode: '421302' },
  { city: 'Malegaon', state: 'Maharashtra', pinCode: '423203' },
  { city: 'Parbhani', state: 'Maharashtra', pinCode: '431401' },
  { city: 'Beed', state: 'Maharashtra', pinCode: '431122' },
  { city: 'Gondia', state: 'Maharashtra', pinCode: '441601' },
  { city: 'Alibag', state: 'Maharashtra', pinCode: '402201' },
  { city: 'Lonavala', state: 'Maharashtra', pinCode: '410401' },
  { city: 'Shirdi', state: 'Maharashtra', pinCode: '423109' },

  // Manipur
  { city: 'Imphal', state: 'Manipur', pinCode: '795001' },
  { city: 'Churachandpur', state: 'Manipur', pinCode: '795128' },
  { city: 'Thoubal', state: 'Manipur', pinCode: '795138' },

  // Meghalaya
  { city: 'Shillong', state: 'Meghalaya', pinCode: '793001' },
  { city: 'Tura', state: 'Meghalaya', pinCode: '794001' },
  { city: 'Cherrapunji', state: 'Meghalaya', pinCode: '793108', aliases: ['Sohra'] },

  // Mizoram
  { city: 'Aizawl', state: 'Mizoram', pinCode: '796001' },
  { city: 'Lunglei', state: 'Mizoram', pinCode: '796701' },

  // Nagaland
  { city: 'Kohima', state: 'Nagaland', pinCode: '797001' },
  { city: 'Dimapur', state: 'Nagaland', pinCode: '797112' },
  { city: 'Mokokchung', state: 'Nagaland', pinCode: '798601' },

  // Odisha
  { city: 'Bhubaneswar', state: 'Odisha', pinCode: '751001' },
  { city: 'Cuttack', state: 'Odisha', pinCode: '753001' },
  { city: 'Rourkela', state: 'Odisha', pinCode: '769001' },
  { city: 'Berhampur', state: 'Odisha', pinCode: '760001', aliases: ['Brahmapur'] },
  { city: 'Sambalpur', state: 'Odisha', pinCode: '768001' },
  { city: 'Puri', state: 'Odisha', pinCode: '752001' },
  { city: 'Balasore', state: 'Odisha', pinCode: '756001' },
  { city: 'Bhadrak', state: 'Odisha', pinCode: '756100' },
  { city: 'Baripada', state: 'Odisha', pinCode: '757001' },
  { city: 'Jharsuguda', state: 'Odisha', pinCode: '768201' },
  { city: 'Koraput', state: 'Odisha', pinCode: '764020' },
  { city: 'Angul', state: 'Odisha', pinCode: '759122' },

  // Puducherry
  { city: 'Puducherry', state: 'Puducherry', pinCode: '605001', aliases: ['Pondicherry'] },
  { city: 'Karaikal', state: 'Puducherry', pinCode: '609602' },

  // Punjab (thorough coverage for Bawa & Co.'s home region)
  { city: 'Amritsar', state: 'Punjab', pinCode: '143001' },
  { city: 'Ludhiana', state: 'Punjab', pinCode: '141001' },
  { city: 'Jalandhar', state: 'Punjab', pinCode: '144001' },
  { city: 'Patiala', state: 'Punjab', pinCode: '147001' },
  { city: 'Bathinda', state: 'Punjab', pinCode: '151001', aliases: ['Bhatinda'] },
  { city: 'Mohali', state: 'Punjab', pinCode: '160055', aliases: ['SAS Nagar', 'Sahibzada Ajit Singh Nagar'] },
  { city: 'Pathankot', state: 'Punjab', pinCode: '145001' },
  { city: 'Hoshiarpur', state: 'Punjab', pinCode: '146001' },
  { city: 'Batala', state: 'Punjab', pinCode: '143505' },
  { city: 'Moga', state: 'Punjab', pinCode: '142001' },
  { city: 'Abohar', state: 'Punjab', pinCode: '152116' },
  { city: 'Khanna', state: 'Punjab', pinCode: '141401' },
  { city: 'Phagwara', state: 'Punjab', pinCode: '144401' },
  { city: 'Muktsar', state: 'Punjab', pinCode: '152026', aliases: ['Sri Muktsar Sahib'] },
  { city: 'Barnala', state: 'Punjab', pinCode: '148101' },
  { city: 'Rajpura', state: 'Punjab', pinCode: '140401' },
  { city: 'Firozpur', state: 'Punjab', pinCode: '152002', aliases: ['Ferozepur'] },
  { city: 'Kapurthala', state: 'Punjab', pinCode: '144601' },
  { city: 'Sangrur', state: 'Punjab', pinCode: '148001' },
  { city: 'Gurdaspur', state: 'Punjab', pinCode: '143521' },
  { city: 'Faridkot', state: 'Punjab', pinCode: '151203' },
  { city: 'Fazilka', state: 'Punjab', pinCode: '152123' },
  { city: 'Mansa', state: 'Punjab', pinCode: '151505' },
  { city: 'Rupnagar', state: 'Punjab', pinCode: '140001', aliases: ['Ropar'] },
  { city: 'Tarn Taran', state: 'Punjab', pinCode: '143401' },
  { city: 'Zirakpur', state: 'Punjab', pinCode: '140603' },
  { city: 'Kharar', state: 'Punjab', pinCode: '140301' },
  { city: 'Derabassi', state: 'Punjab', pinCode: '140507' },
  { city: 'Malerkotla', state: 'Punjab', pinCode: '148023' },
  { city: 'Nawanshahr', state: 'Punjab', pinCode: '144514', aliases: ['SBS Nagar'] },
  { city: 'Kotkapura', state: 'Punjab', pinCode: '151204' },
  { city: 'Jagraon', state: 'Punjab', pinCode: '142026' },
  { city: 'Nabha', state: 'Punjab', pinCode: '147201' },
  { city: 'Sunam', state: 'Punjab', pinCode: '148028' },
  { city: 'Gobindgarh', state: 'Punjab', pinCode: '147301', aliases: ['Mandi Gobindgarh'] },
  { city: 'Anandpur Sahib', state: 'Punjab', pinCode: '140118' },
  { city: 'Samana', state: 'Punjab', pinCode: '147101' },
  { city: 'Nangal', state: 'Punjab', pinCode: '140124' },
  { city: 'Nakodar', state: 'Punjab', pinCode: '144040' },

  // Rajasthan
  { city: 'Jaipur', state: 'Rajasthan', pinCode: '302001' },
  { city: 'Jodhpur', state: 'Rajasthan', pinCode: '342001' },
  { city: 'Udaipur', state: 'Rajasthan', pinCode: '313001' },
  { city: 'Kota', state: 'Rajasthan', pinCode: '324001' },
  { city: 'Ajmer', state: 'Rajasthan', pinCode: '305001' },
  { city: 'Bikaner', state: 'Rajasthan', pinCode: '334001' },
  { city: 'Alwar', state: 'Rajasthan', pinCode: '301001' },
  { city: 'Bhilwara', state: 'Rajasthan', pinCode: '311001' },
  { city: 'Bharatpur', state: 'Rajasthan', pinCode: '321001' },
  { city: 'Sikar', state: 'Rajasthan', pinCode: '332001' },
  { city: 'Pali', state: 'Rajasthan', pinCode: '306401' },
  { city: 'Sri Ganganagar', state: 'Rajasthan', pinCode: '335001', aliases: ['Ganganagar'] },
  { city: 'Jaisalmer', state: 'Rajasthan', pinCode: '345001' },
  { city: 'Pushkar', state: 'Rajasthan', pinCode: '305022' },
  { city: 'Chittorgarh', state: 'Rajasthan', pinCode: '312001' },
  { city: 'Hanumangarh', state: 'Rajasthan', pinCode: '335512' },
  { city: 'Bhiwadi', state: 'Rajasthan', pinCode: '301019' },
  { city: 'Barmer', state: 'Rajasthan', pinCode: '344001' },
  { city: 'Jhunjhunu', state: 'Rajasthan', pinCode: '333001' },
  { city: 'Nagaur', state: 'Rajasthan', pinCode: '341001' },
  { city: 'Tonk', state: 'Rajasthan', pinCode: '304001' },
  { city: 'Sawai Madhopur', state: 'Rajasthan', pinCode: '322001' },
  { city: 'Mount Abu', state: 'Rajasthan', pinCode: '307501' },
  { city: 'Kishangarh', state: 'Rajasthan', pinCode: '305801' },
  { city: 'Beawar', state: 'Rajasthan', pinCode: '305901' },

  // Sikkim
  { city: 'Gangtok', state: 'Sikkim', pinCode: '737101' },
  { city: 'Namchi', state: 'Sikkim', pinCode: '737126' },

  // Tamil Nadu
  { city: 'Chennai', state: 'Tamil Nadu', pinCode: '600001', aliases: ['Madras'] },
  { city: 'Coimbatore', state: 'Tamil Nadu', pinCode: '641001' },
  { city: 'Madurai', state: 'Tamil Nadu', pinCode: '625001' },
  { city: 'Tiruchirappalli', state: 'Tamil Nadu', pinCode: '620001', aliases: ['Trichy'] },
  { city: 'Salem', state: 'Tamil Nadu', pinCode: '636001' },
  { city: 'Tirunelveli', state: 'Tamil Nadu', pinCode: '627001' },
  { city: 'Tiruppur', state: 'Tamil Nadu', pinCode: '641601' },
  { city: 'Erode', state: 'Tamil Nadu', pinCode: '638001' },
  { city: 'Vellore', state: 'Tamil Nadu', pinCode: '632001' },
  { city: 'Thoothukudi', state: 'Tamil Nadu', pinCode: '628001', aliases: ['Tuticorin'] },
  { city: 'Thanjavur', state: 'Tamil Nadu', pinCode: '613001', aliases: ['Tanjore'] },
  { city: 'Dindigul', state: 'Tamil Nadu', pinCode: '624001' },
  { city: 'Kanchipuram', state: 'Tamil Nadu', pinCode: '631501' },
  { city: 'Nagercoil', state: 'Tamil Nadu', pinCode: '629001' },
  { city: 'Karur', state: 'Tamil Nadu', pinCode: '639001' },
  { city: 'Hosur', state: 'Tamil Nadu', pinCode: '635109' },
  { city: 'Kumbakonam', state: 'Tamil Nadu', pinCode: '612001' },
  { city: 'Cuddalore', state: 'Tamil Nadu', pinCode: '607001' },
  { city: 'Ooty', state: 'Tamil Nadu', pinCode: '643001', aliases: ['Udhagamandalam'] },
  { city: 'Kanyakumari', state: 'Tamil Nadu', pinCode: '629702' },
  { city: 'Rameswaram', state: 'Tamil Nadu', pinCode: '623526' },
  { city: 'Sivakasi', state: 'Tamil Nadu', pinCode: '626123' },
  { city: 'Kodaikanal', state: 'Tamil Nadu', pinCode: '624101' },
  { city: 'Tambaram', state: 'Tamil Nadu', pinCode: '600045' },

  // Telangana
  { city: 'Hyderabad', state: 'Telangana', pinCode: '500001', aliases: ['Secunderabad'] },
  { city: 'Warangal', state: 'Telangana', pinCode: '506002' },
  { city: 'Nizamabad', state: 'Telangana', pinCode: '503001' },
  { city: 'Karimnagar', state: 'Telangana', pinCode: '505001' },
  { city: 'Khammam', state: 'Telangana', pinCode: '507001' },
  { city: 'Secunderabad', state: 'Telangana', pinCode: '500003' },
  { city: 'Mahbubnagar', state: 'Telangana', pinCode: '509001' },
  { city: 'Ramagundam', state: 'Telangana', pinCode: '505208' },
  { city: 'Adilabad', state: 'Telangana', pinCode: '504001' },
  { city: 'Nalgonda', state: 'Telangana', pinCode: '508001' },

  // Tripura
  { city: 'Agartala', state: 'Tripura', pinCode: '799001' },
  { city: 'Udaipur Tripura', state: 'Tripura', pinCode: '799120' },

  // Uttar Pradesh
  { city: 'Lucknow', state: 'Uttar Pradesh', pinCode: '226001' },
  { city: 'Noida', state: 'Uttar Pradesh', pinCode: '201301' },
  { city: 'Greater Noida', state: 'Uttar Pradesh', pinCode: '201310' },
  { city: 'Ghaziabad', state: 'Uttar Pradesh', pinCode: '201001' },
  { city: 'Kanpur', state: 'Uttar Pradesh', pinCode: '208001' },
  { city: 'Agra', state: 'Uttar Pradesh', pinCode: '282001' },
  { city: 'Varanasi', state: 'Uttar Pradesh', pinCode: '221001', aliases: ['Benaras', 'Kashi'] },
  { city: 'Prayagraj', state: 'Uttar Pradesh', pinCode: '211001', aliases: ['Allahabad'] },
  { city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' },
  { city: 'Bareilly', state: 'Uttar Pradesh', pinCode: '243001' },
  { city: 'Aligarh', state: 'Uttar Pradesh', pinCode: '202001' },
  { city: 'Moradabad', state: 'Uttar Pradesh', pinCode: '244001' },
  { city: 'Saharanpur', state: 'Uttar Pradesh', pinCode: '247001' },
  { city: 'Gorakhpur', state: 'Uttar Pradesh', pinCode: '273001' },
  { city: 'Ayodhya', state: 'Uttar Pradesh', pinCode: '224123', aliases: ['Faizabad'] },
  { city: 'Jhansi', state: 'Uttar Pradesh', pinCode: '284001' },
  { city: 'Mathura', state: 'Uttar Pradesh', pinCode: '281001' },
  { city: 'Vrindavan', state: 'Uttar Pradesh', pinCode: '281121' },
  { city: 'Muzaffarnagar', state: 'Uttar Pradesh', pinCode: '251001' },
  { city: 'Firozabad', state: 'Uttar Pradesh', pinCode: '283203' },
  { city: 'Shahjahanpur', state: 'Uttar Pradesh', pinCode: '242001' },
  { city: 'Rampur', state: 'Uttar Pradesh', pinCode: '244901' },
  { city: 'Mirzapur', state: 'Uttar Pradesh', pinCode: '231001' },
  { city: 'Etawah', state: 'Uttar Pradesh', pinCode: '206001' },
  { city: 'Bulandshahr', state: 'Uttar Pradesh', pinCode: '203001' },
  { city: 'Hapur', state: 'Uttar Pradesh', pinCode: '245101' },
  { city: 'Jaunpur', state: 'Uttar Pradesh', pinCode: '222001' },
  { city: 'Sitapur', state: 'Uttar Pradesh', pinCode: '261001' },
  { city: 'Sultanpur', state: 'Uttar Pradesh', pinCode: '228001' },
  { city: 'Raebareli', state: 'Uttar Pradesh', pinCode: '229001' },
  { city: 'Azamgarh', state: 'Uttar Pradesh', pinCode: '276001' },
  { city: 'Bahraich', state: 'Uttar Pradesh', pinCode: '271801' },
  { city: 'Bijnor', state: 'Uttar Pradesh', pinCode: '246701' },
  { city: 'Unnao', state: 'Uttar Pradesh', pinCode: '209801' },

  // Uttarakhand
  { city: 'Dehradun', state: 'Uttarakhand', pinCode: '248001' },
  { city: 'Haridwar', state: 'Uttarakhand', pinCode: '249401' },
  { city: 'Rishikesh', state: 'Uttarakhand', pinCode: '249201' },
  { city: 'Haldwani', state: 'Uttarakhand', pinCode: '263139' },
  { city: 'Roorkee', state: 'Uttarakhand', pinCode: '247667' },
  { city: 'Rudrapur', state: 'Uttarakhand', pinCode: '263153' },
  { city: 'Nainital', state: 'Uttarakhand', pinCode: '263001' },
  { city: 'Mussoorie', state: 'Uttarakhand', pinCode: '248179' },
  { city: 'Kashipur', state: 'Uttarakhand', pinCode: '244713' },
  { city: 'Almora', state: 'Uttarakhand', pinCode: '263601' },
  { city: 'Pithoragarh', state: 'Uttarakhand', pinCode: '262501' },
  { city: 'Kotdwar', state: 'Uttarakhand', pinCode: '246149' },

  // West Bengal
  { city: 'Kolkata', state: 'West Bengal', pinCode: '700001', aliases: ['Calcutta'] },
  { city: 'Howrah', state: 'West Bengal', pinCode: '711101' },
  { city: 'Siliguri', state: 'West Bengal', pinCode: '734001' },
  { city: 'Durgapur', state: 'West Bengal', pinCode: '713201' },
  { city: 'Asansol', state: 'West Bengal', pinCode: '713301' },
  { city: 'Darjeeling', state: 'West Bengal', pinCode: '734101' },
  { city: 'Kharagpur', state: 'West Bengal', pinCode: '721301' },
  { city: 'Bardhaman', state: 'West Bengal', pinCode: '713101', aliases: ['Burdwan'] },
  { city: 'Malda', state: 'West Bengal', pinCode: '732101' },
  { city: 'Baharampur', state: 'West Bengal', pinCode: '742101' },
  { city: 'Haldia', state: 'West Bengal', pinCode: '721602' },
  { city: 'Jalpaiguri', state: 'West Bengal', pinCode: '735101' },
  { city: 'Krishnanagar', state: 'West Bengal', pinCode: '741101' },
  { city: 'Midnapore', state: 'West Bengal', pinCode: '721101', aliases: ['Medinipur'] },
  { city: 'Bankura', state: 'West Bengal', pinCode: '722101' },
  { city: 'Kalimpong', state: 'West Bengal', pinCode: '734301' },
  { city: 'Kalyani', state: 'West Bengal', pinCode: '741235' },
  { city: 'Raiganj', state: 'West Bengal', pinCode: '733134' },
  { city: 'Purulia', state: 'West Bengal', pinCode: '723101' },
  { city: 'Bolpur', state: 'West Bengal', pinCode: '731204', aliases: ['Santiniketan'] },
].sort((a, b) => a.city.localeCompare(b.city));

export function searchBuiltinLocations(rawQuery: string, limit = 15): IndiaLocation[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return INDIA_LOCATIONS.slice(0, limit).map((loc) => ({ ...loc, source: 'builtin' }));
  }

  const startsWith: IndiaLocation[] = [];
  const includes: IndiaLocation[] = [];

  for (const loc of INDIA_LOCATIONS) {
    const cityLower = loc.city.toLowerCase();
    const stateLower = loc.state.toLowerCase();
    const aliasMatch = (loc.aliases || []).some((a) => a.toLowerCase().includes(q));
    const aliasPrefix = (loc.aliases || []).some((a) => a.toLowerCase().startsWith(q));

    if (cityLower.startsWith(q) || aliasPrefix) {
      startsWith.push({ ...loc, source: 'builtin' });
    } else if (
      cityLower.includes(q) ||
      stateLower.includes(q) ||
      loc.pinCode.startsWith(q) ||
      aliasMatch
    ) {
      includes.push({ ...loc, source: 'builtin' });
    }
  }

  return [...startsWith, ...includes].slice(0, limit);
}

export function findBuiltinByPin(pin: string): IndiaLocation[] {
  const clean = pin.replace(/\D/g, '').slice(0, 6);
  if (clean.length < 3) return [];
  return INDIA_LOCATIONS.filter((loc) => loc.pinCode.startsWith(clean)).map((loc) => ({
    ...loc,
    source: 'builtin',
  }));
}
