// Static game data: regions, countries, airports, aircraft, rival airlines.
(function (root) {
  'use strict';

  const REGIONS = {
    na: 'North America', sa: 'South America', eu: 'Europe', me: 'Middle East',
    af: 'Africa', as: 'Asia', oc: 'Oceania'
  };

  // code: [name, region, registration prefix]
  const COUNTRIES = {
    US: ['United States', 'na', 'N'], CA: ['Canada', 'na', 'C-'], MX: ['Mexico', 'na', 'XA-'],
    PA: ['Panama', 'na', 'HP-'], CR: ['Costa Rica', 'na', 'TI-'], GT: ['Guatemala', 'na', 'TG-'],
    SV: ['El Salvador', 'na', 'YS-'], CU: ['Cuba', 'na', 'CU-'], JM: ['Jamaica', 'na', '6Y-'],
    BS: ['Bahamas', 'na', 'C6-'], DO: ['Dominican Republic', 'na', 'HI'], SX: ['Sint Maarten', 'na', 'PJ-'],
    BB: ['Barbados', 'na', '8P-'],
    BR: ['Brazil', 'sa', 'PR-'], AR: ['Argentina', 'sa', 'LV-'], CL: ['Chile', 'sa', 'CC-'],
    PE: ['Peru', 'sa', 'OB-'], CO: ['Colombia', 'sa', 'HK-'], EC: ['Ecuador', 'sa', 'HC-'],
    VE: ['Venezuela', 'sa', 'YV'], UY: ['Uruguay', 'sa', 'CX-'], PY: ['Paraguay', 'sa', 'ZP-'],
    BO: ['Bolivia', 'sa', 'CP-'],
    GB: ['United Kingdom', 'eu', 'G-'], IE: ['Ireland', 'eu', 'EI-'], FR: ['France', 'eu', 'F-'],
    NL: ['Netherlands', 'eu', 'PH-'], BE: ['Belgium', 'eu', 'OO-'], DE: ['Germany', 'eu', 'D-'],
    CH: ['Switzerland', 'eu', 'HB-'], AT: ['Austria', 'eu', 'OE-'], CZ: ['Czechia', 'eu', 'OK-'],
    PL: ['Poland', 'eu', 'SP-'], HU: ['Hungary', 'eu', 'HA-'], DK: ['Denmark', 'eu', 'OY-'],
    SE: ['Sweden', 'eu', 'SE-'], NO: ['Norway', 'eu', 'LN-'], FI: ['Finland', 'eu', 'OH-'],
    IS: ['Iceland', 'eu', 'TF-'], ES: ['Spain', 'eu', 'EC-'], PT: ['Portugal', 'eu', 'CS-'],
    IT: ['Italy', 'eu', 'I-'], GR: ['Greece', 'eu', 'SX-'], TR: ['Türkiye', 'eu', 'TC-'],
    RO: ['Romania', 'eu', 'YR-'], BG: ['Bulgaria', 'eu', 'LZ-'], RS: ['Serbia', 'eu', 'YU-'],
    HR: ['Croatia', 'eu', '9A-'], UA: ['Ukraine', 'eu', 'UR-'], RU: ['Russia', 'eu', 'RA-'],
    LV: ['Latvia', 'eu', 'YL-'], LT: ['Lithuania', 'eu', 'LY-'], EE: ['Estonia', 'eu', 'ES-'],
    MT: ['Malta', 'eu', '9H-'], CY: ['Cyprus', 'eu', '5B-'],
    AE: ['United Arab Emirates', 'me', 'A6-'], QA: ['Qatar', 'me', 'A7-'], SA: ['Saudi Arabia', 'me', 'HZ-'],
    IL: ['Israel', 'me', '4X-'], JO: ['Jordan', 'me', 'JY-'], BH: ['Bahrain', 'me', 'A9C-'],
    KW: ['Kuwait', 'me', '9K-'], OM: ['Oman', 'me', 'A4O-'], IR: ['Iran', 'me', 'EP-'],
    LB: ['Lebanon', 'me', 'OD-'],
    EG: ['Egypt', 'af', 'SU-'], ZA: ['South Africa', 'af', 'ZS-'], KE: ['Kenya', 'af', '5Y-'],
    ET: ['Ethiopia', 'af', 'ET-'], NG: ['Nigeria', 'af', '5N-'], GH: ['Ghana', 'af', '9G-'],
    MA: ['Morocco', 'af', 'CN-'], DZ: ['Algeria', 'af', '7T-'], TN: ['Tunisia', 'af', 'TS-'],
    SN: ['Senegal', 'af', '6V-'], TZ: ['Tanzania', 'af', '5H-'], UG: ['Uganda', 'af', '5X-'],
    RW: ['Rwanda', 'af', '9XR-'], AO: ['Angola', 'af', 'D2-'], NA: ['Namibia', 'af', 'V5-'],
    MU: ['Mauritius', 'af', '3B-'], SC: ['Seychelles', 'af', 'S7-'], MG: ['Madagascar', 'af', '5R-'],
    ZW: ['Zimbabwe', 'af', 'Z-'], SD: ['Sudan', 'af', 'ST-'], CI: ["Côte d'Ivoire", 'af', 'TU-'],
    JP: ['Japan', 'as', 'JA'], KR: ['South Korea', 'as', 'HL'], CN: ['China', 'as', 'B-'],
    HK: ['Hong Kong', 'as', 'B-H'], MO: ['Macau', 'as', 'B-M'], TW: ['Taiwan', 'as', 'B-'],
    PH: ['Philippines', 'as', 'RP-C'], TH: ['Thailand', 'as', 'HS-'], VN: ['Vietnam', 'as', 'VN-'],
    KH: ['Cambodia', 'as', 'XU-'], MM: ['Myanmar', 'as', 'XY-'], MY: ['Malaysia', 'as', '9M-'],
    SG: ['Singapore', 'as', '9V-'], ID: ['Indonesia', 'as', 'PK-'], BN: ['Brunei', 'as', 'V8-'],
    IN: ['India', 'as', 'VT-'], LK: ['Sri Lanka', 'as', '4R-'], MV: ['Maldives', 'as', '8Q-'],
    NP: ['Nepal', 'as', '9N-'], BD: ['Bangladesh', 'as', 'S2-'], PK: ['Pakistan', 'as', 'AP-'],
    UZ: ['Uzbekistan', 'as', 'UK'], KZ: ['Kazakhstan', 'as', 'UP-'], MN: ['Mongolia', 'as', 'JU-'],
    AU: ['Australia', 'oc', 'VH-'], NZ: ['New Zealand', 'oc', 'ZK-'], FJ: ['Fiji', 'oc', 'DQ-'],
    PF: ['French Polynesia', 'oc', 'F-O'], NC: ['New Caledonia', 'oc', 'F-O'], PG: ['Papua New Guinea', 'oc', 'P2-'],
    CK: ['Cook Islands', 'oc', 'E5-']
  };

  // CODE|City|Country|lat|lon|size(1-5)|flags(t=tourist)|region override
  const AIRPORT_TABLE = `
ATL|Atlanta|US|33.64|-84.43|5
ORD|Chicago|US|41.98|-87.90|5
MDW|Chicago Midway|US|41.79|-87.75|3
LAX|Los Angeles|US|33.94|-118.41|5
DFW|Dallas–Fort Worth|US|32.90|-97.04|5
DEN|Denver|US|39.86|-104.67|5
JFK|New York JFK|US|40.64|-73.78|5
LGA|New York LaGuardia|US|40.78|-73.87|4
EWR|Newark|US|40.69|-74.17|4
SFO|San Francisco|US|37.62|-122.38|4
SEA|Seattle|US|47.45|-122.31|4
LAS|Las Vegas|US|36.08|-115.15|4|t
MCO|Orlando|US|28.43|-81.31|4|t
MIA|Miami|US|25.80|-80.29|4|t
CLT|Charlotte|US|35.21|-80.94|4
PHX|Phoenix|US|33.43|-112.01|4
IAH|Houston|US|29.99|-95.34|4
BOS|Boston|US|42.36|-71.01|4
MSP|Minneapolis|US|44.88|-93.22|4
DTW|Detroit|US|42.21|-83.35|4
PHL|Philadelphia|US|39.87|-75.24|4
IAD|Washington Dulles|US|38.95|-77.46|4
DCA|Washington Reagan|US|38.85|-77.04|3
BWI|Baltimore|US|39.18|-76.67|3
FLL|Fort Lauderdale|US|26.07|-80.15|3|t
SLC|Salt Lake City|US|40.79|-111.98|4
SAN|San Diego|US|32.73|-117.19|3|t
TPA|Tampa|US|27.98|-82.53|3|t
PDX|Portland|US|45.59|-122.60|3
STL|St. Louis|US|38.75|-90.37|3
BNA|Nashville|US|36.12|-86.68|3|t
AUS|Austin|US|30.19|-97.67|3
MCI|Kansas City|US|39.30|-94.71|3
IND|Indianapolis|US|39.72|-86.29|3
CLE|Cleveland|US|41.41|-81.85|3
CMH|Columbus|US|40.00|-82.89|3
CVG|Cincinnati|US|39.05|-84.66|3
PIT|Pittsburgh|US|40.49|-80.23|3
MKE|Milwaukee|US|42.95|-87.90|3
RDU|Raleigh–Durham|US|35.88|-78.79|3
MSY|New Orleans|US|29.99|-90.26|3|t
SMF|Sacramento|US|38.70|-121.59|3
SJC|San Jose|US|37.36|-121.93|3
SNA|Santa Ana|US|33.68|-117.87|3
SAT|San Antonio|US|29.53|-98.47|3
HNL|Honolulu|US|21.32|-157.92|4|t|oc
OGG|Maui|US|20.90|-156.43|2|t|oc
ANC|Anchorage|US|61.17|-150.00|3
FAI|Fairbanks|US|64.82|-147.86|1
JNU|Juneau|US|58.35|-134.58|1|t
GUM|Guam|US|13.48|144.80|2|t|oc
SJU|San Juan|US|18.44|-66.00|3|t
MEM|Memphis|US|35.04|-89.98|2
SDF|Louisville|US|38.17|-85.74|2
OMA|Omaha|US|41.30|-95.89|2
DSM|Des Moines|US|41.53|-93.66|2
MSN|Madison|US|43.14|-89.34|2
GRR|Grand Rapids|US|42.88|-85.52|2
TUL|Tulsa|US|36.20|-95.89|2
OKC|Oklahoma City|US|35.39|-97.60|2
ABQ|Albuquerque|US|35.04|-106.61|2
BOI|Boise|US|43.56|-116.22|2
BUF|Buffalo|US|42.94|-78.73|2
ALB|Albany|US|42.75|-73.80|2
CHS|Charleston|US|32.90|-80.04|2|t
SAV|Savannah|US|32.13|-81.20|2|t
JAX|Jacksonville|US|30.49|-81.69|2
RSW|Fort Myers|US|26.54|-81.76|2|t
ELP|El Paso|US|31.81|-106.38|2
TUS|Tucson|US|32.12|-110.94|2
RNO|Reno|US|39.50|-119.77|2
BHM|Birmingham|US|33.56|-86.75|2
GRB|Green Bay|US|44.49|-88.13|1
SBN|South Bend|US|41.71|-86.32|1
PIA|Peoria|US|40.66|-89.69|1
FWA|Fort Wayne|US|40.98|-85.20|1
CID|Cedar Rapids|US|41.88|-91.71|1
MLI|Quad Cities|US|41.45|-90.51|1
FSD|Sioux Falls|US|43.58|-96.74|1
BZN|Bozeman|US|45.78|-111.15|1|t
JAC|Jackson Hole|US|43.61|-110.74|1|t
ASE|Aspen|US|39.22|-106.87|1|t
BTV|Burlington|US|44.47|-73.15|1
PWM|Portland, Maine|US|43.65|-70.31|1
PSP|Palm Springs|US|33.83|-116.51|1|t
YYZ|Toronto|CA|43.68|-79.63|4
YUL|Montréal|CA|45.47|-73.74|4
YVR|Vancouver|CA|49.19|-123.18|4
YYC|Calgary|CA|51.13|-114.01|3
YEG|Edmonton|CA|53.31|-113.58|3
YOW|Ottawa|CA|45.32|-75.67|3
YWG|Winnipeg|CA|49.91|-97.24|2
YHZ|Halifax|CA|44.88|-63.51|2
YQB|Québec City|CA|46.79|-71.39|2|t
YXE|Saskatoon|CA|52.17|-106.70|1
YYT|St. John's|CA|47.62|-52.75|1
YXY|Whitehorse|CA|60.71|-135.07|1
MEX|Mexico City|MX|19.44|-99.07|5
CUN|Cancún|MX|21.04|-86.87|4|t
GDL|Guadalajara|MX|20.52|-103.31|3
MTY|Monterrey|MX|25.78|-100.11|3
TIJ|Tijuana|MX|32.54|-116.97|3
SJD|Los Cabos|MX|23.15|-109.72|2|t
PVR|Puerto Vallarta|MX|20.68|-105.25|2|t
PTY|Panama City|PA|9.07|-79.38|4
SJO|San José|CR|9.99|-84.20|3|t
GUA|Guatemala City|GT|14.58|-90.53|2
SAL|San Salvador|SV|13.44|-89.06|2
HAV|Havana|CU|22.99|-82.41|3|t
MBJ|Montego Bay|JM|18.50|-77.91|2|t
NAS|Nassau|BS|25.04|-77.47|2|t
PUJ|Punta Cana|DO|18.57|-68.36|3|t
SXM|St. Maarten|SX|18.04|-63.11|2|t
BGI|Barbados|BB|13.07|-59.49|2|t
GRU|São Paulo|BR|-23.43|-46.47|5
GIG|Rio de Janeiro|BR|-22.81|-43.25|4|t
BSB|Brasília|BR|-15.87|-47.92|3
SSA|Salvador|BR|-12.91|-38.33|2|t
REC|Recife|BR|-8.13|-34.92|2
FOR|Fortaleza|BR|-3.78|-38.53|2|t
MAO|Manaus|BR|-3.04|-60.05|2
POA|Porto Alegre|BR|-29.99|-51.17|2
EZE|Buenos Aires|AR|-34.82|-58.54|4
COR|Córdoba|AR|-31.32|-64.21|2
USH|Ushuaia|AR|-54.84|-68.30|1|t
SCL|Santiago|CL|-33.39|-70.79|4
IPC|Easter Island|CL|-27.16|-109.42|1|t|oc
LIM|Lima|PE|-12.02|-77.11|4
CUZ|Cusco|PE|-13.54|-71.94|2|t
BOG|Bogotá|CO|4.70|-74.15|4
MDE|Medellín|CO|6.16|-75.42|3
CTG|Cartagena|CO|10.44|-75.51|2|t
UIO|Quito|EC|-0.13|-78.36|3
GYE|Guayaquil|EC|-2.16|-79.88|2
GPS|Galápagos|EC|-0.45|-90.27|1|t
CCS|Caracas|VE|10.60|-66.99|3
MVD|Montevideo|UY|-34.84|-56.03|2
ASU|Asunción|PY|-25.24|-57.52|2
VVI|Santa Cruz|BO|-17.64|-63.14|2
LPB|La Paz|BO|-16.51|-68.19|2
LHR|London Heathrow|GB|51.47|-0.45|5
LGW|London Gatwick|GB|51.15|-0.18|4
MAN|Manchester|GB|53.35|-2.27|3
EDI|Edinburgh|GB|55.95|-3.37|3|t
DUB|Dublin|IE|53.42|-6.27|4
CDG|Paris CDG|FR|49.01|2.55|5|t
ORY|Paris Orly|FR|48.72|2.38|3
NCE|Nice|FR|43.66|7.22|3|t
LYS|Lyon|FR|45.73|5.08|2
MRS|Marseille|FR|43.44|5.21|2
AMS|Amsterdam|NL|52.31|4.76|5
BRU|Brussels|BE|50.90|4.48|3
FRA|Frankfurt|DE|50.03|8.57|5
MUC|Munich|DE|48.35|11.79|4
BER|Berlin|DE|52.37|13.50|4
HAM|Hamburg|DE|53.63|9.99|3
DUS|Düsseldorf|DE|51.29|6.77|3
ZRH|Zürich|CH|47.46|8.55|4
GVA|Geneva|CH|46.24|6.11|3
VIE|Vienna|AT|48.11|16.57|4
PRG|Prague|CZ|50.10|14.26|3|t
WAW|Warsaw|PL|52.17|20.97|3
KRK|Kraków|PL|50.08|19.78|2|t
BUD|Budapest|HU|47.44|19.26|3
CPH|Copenhagen|DK|55.62|12.65|4
ARN|Stockholm|SE|59.65|17.92|3
OSL|Oslo|NO|60.19|11.10|3
TOS|Tromsø|NO|69.68|18.92|1|t
HEL|Helsinki|FI|60.32|24.96|3
KEF|Reykjavík|IS|63.99|-22.61|2|t
MAD|Madrid|ES|40.47|-3.56|5
BCN|Barcelona|ES|41.30|2.08|4|t
PMI|Palma de Mallorca|ES|39.55|2.74|3|t
AGP|Málaga|ES|36.67|-4.50|3|t
LIS|Lisbon|PT|38.77|-9.13|4|t
OPO|Porto|PT|41.24|-8.68|2
FCO|Rome|IT|41.80|12.25|4|t
MXP|Milan|IT|45.63|8.72|4
VCE|Venice|IT|45.51|12.35|3|t
NAP|Naples|IT|40.89|14.29|2
ATH|Athens|GR|37.94|23.94|4|t
JTR|Santorini|GR|36.40|25.48|1|t
IST|Istanbul|TR|41.26|28.74|5
AYT|Antalya|TR|36.90|30.80|3|t
OTP|Bucharest|RO|44.57|26.09|3
SOF|Sofia|BG|42.70|23.41|2
BEG|Belgrade|RS|44.82|20.31|2
ZAG|Zagreb|HR|45.74|16.07|2
DBV|Dubrovnik|HR|42.56|18.27|1|t
KBP|Kyiv|UA|50.35|30.89|3
SVO|Moscow|RU|55.97|37.41|5
LED|St. Petersburg|RU|59.80|30.26|3|t
OVB|Novosibirsk|RU|55.01|82.65|2||as
VVO|Vladivostok|RU|43.40|132.15|2||as
RIX|Riga|LV|56.92|23.97|2
VNO|Vilnius|LT|54.63|25.29|2
TLL|Tallinn|EE|59.41|24.83|2
MLA|Malta|MT|35.86|14.48|2|t
LCA|Larnaca|CY|34.88|33.63|2|t
DXB|Dubai|AE|25.25|55.36|5|t
AUH|Abu Dhabi|AE|24.43|54.65|4
DOH|Doha|QA|25.27|51.61|5
RUH|Riyadh|SA|24.96|46.70|4
JED|Jeddah|SA|21.68|39.16|4
TLV|Tel Aviv|IL|32.01|34.89|3
AMM|Amman|JO|31.72|35.99|3
BAH|Bahrain|BH|26.27|50.63|2
KWI|Kuwait City|KW|29.24|47.97|3
MCT|Muscat|OM|23.59|58.28|3
IKA|Tehran|IR|35.42|51.15|3
BEY|Beirut|LB|33.82|35.49|2
CAI|Cairo|EG|30.12|31.41|4|t
JNB|Johannesburg|ZA|-26.14|28.25|4
CPT|Cape Town|ZA|-33.97|18.60|3|t
DUR|Durban|ZA|-29.61|31.12|2
NBO|Nairobi|KE|-1.32|36.93|3|t
ADD|Addis Ababa|ET|8.98|38.80|4
LOS|Lagos|NG|6.58|3.32|3
ABV|Abuja|NG|9.01|7.26|2
ACC|Accra|GH|5.61|-0.17|2
ABJ|Abidjan|CI|5.26|-3.93|2
CMN|Casablanca|MA|33.37|-7.59|3
RAK|Marrakesh|MA|31.61|-8.04|2|t
ALG|Algiers|DZ|36.69|3.22|2
TUN|Tunis|TN|36.85|10.23|2|t
DSS|Dakar|SN|14.67|-17.07|2
DAR|Dar es Salaam|TZ|-6.88|39.20|2
ZNZ|Zanzibar|TZ|-6.22|39.22|1|t
EBB|Entebbe|UG|0.04|32.44|2
KGL|Kigali|RW|-1.97|30.14|2
LAD|Luanda|AO|-8.86|13.23|2
WDH|Windhoek|NA|-22.48|17.47|1|t
MRU|Mauritius|MU|-20.43|57.68|2|t
SEZ|Seychelles|SC|-4.67|55.52|1|t
TNR|Antananarivo|MG|-18.80|47.48|1
HRE|Harare|ZW|-17.93|31.09|1
VFA|Victoria Falls|ZW|-18.10|25.84|1|t
KRT|Khartoum|SD|15.59|32.55|2
HND|Tokyo Haneda|JP|35.55|139.78|5
NRT|Tokyo Narita|JP|35.77|140.39|4|t
KIX|Osaka|JP|34.43|135.24|4|t
CTS|Sapporo|JP|42.78|141.69|3|t
FUK|Fukuoka|JP|33.59|130.45|3
OKA|Okinawa|JP|26.20|127.65|3|t
ICN|Seoul|KR|37.46|126.44|5
PUS|Busan|KR|35.18|128.94|3
CJU|Jeju|KR|33.51|126.49|3|t
PEK|Beijing|CN|40.08|116.58|5
PVG|Shanghai Pudong|CN|31.14|121.81|5
SHA|Shanghai Hongqiao|CN|31.20|121.34|4
CAN|Guangzhou|CN|23.39|113.30|5
SZX|Shenzhen|CN|22.64|113.81|4
CTU|Chengdu|CN|30.58|103.95|4
CKG|Chongqing|CN|29.72|106.64|4
KMG|Kunming|CN|25.10|102.93|3
XIY|Xi'an|CN|34.45|108.75|3|t
HGH|Hangzhou|CN|30.23|120.43|3
WUH|Wuhan|CN|30.78|114.21|3
URC|Ürümqi|CN|43.91|87.47|2
HRB|Harbin|CN|45.62|126.25|2
HKG|Hong Kong|HK|22.31|113.91|5|t
MFM|Macau|MO|22.15|113.59|2|t
TPE|Taipei|TW|25.08|121.23|4
MNL|Manila|PH|14.51|121.02|4
CEB|Cebu|PH|10.31|123.98|3|t
BKK|Bangkok|TH|13.69|100.75|5|t
HKT|Phuket|TH|8.11|98.32|3|t
CNX|Chiang Mai|TH|18.77|98.96|2|t
SGN|Ho Chi Minh City|VN|10.82|106.66|4
HAN|Hanoi|VN|21.22|105.81|4
DAD|Da Nang|VN|16.04|108.20|2|t
PNH|Phnom Penh|KH|11.55|104.84|2
REP|Siem Reap|KH|13.41|103.81|1|t
RGN|Yangon|MM|16.91|96.13|2
KUL|Kuala Lumpur|MY|2.75|101.71|4
PEN|Penang|MY|5.30|100.28|2|t
SIN|Singapore|SG|1.36|103.99|5|t
CGK|Jakarta|ID|-6.13|106.66|4
DPS|Bali|ID|-8.75|115.17|3|t
SUB|Surabaya|ID|-7.38|112.79|2
BWN|Brunei|BN|4.94|114.93|1
DEL|Delhi|IN|28.56|77.10|5
BOM|Mumbai|IN|19.09|72.87|5
BLR|Bengaluru|IN|13.20|77.71|4
MAA|Chennai|IN|12.99|80.17|3
HYD|Hyderabad|IN|17.24|78.43|3
CCU|Kolkata|IN|22.65|88.45|3
GOI|Goa|IN|15.38|73.83|2|t
COK|Kochi|IN|10.15|76.40|2|t
CMB|Colombo|LK|7.18|79.88|3|t
MLE|Malé|MV|4.19|73.53|2|t
KTM|Kathmandu|NP|27.70|85.36|2|t
DAC|Dhaka|BD|23.84|90.40|3
KHI|Karachi|PK|24.91|67.16|3
LHE|Lahore|PK|31.52|74.40|2
ISB|Islamabad|PK|33.55|72.83|2
TAS|Tashkent|UZ|41.26|69.28|2
ALA|Almaty|KZ|43.35|77.04|2
NQZ|Astana|KZ|51.02|71.47|2
ULN|Ulaanbaatar|MN|47.65|106.82|1|t
SYD|Sydney|AU|-33.95|151.18|5|t
MEL|Melbourne|AU|-37.67|144.84|4
BNE|Brisbane|AU|-27.38|153.12|4
PER|Perth|AU|-31.94|115.97|3
ADL|Adelaide|AU|-34.95|138.53|3
OOL|Gold Coast|AU|-28.16|153.50|2|t
CNS|Cairns|AU|-16.88|145.75|2|t
DRW|Darwin|AU|-12.41|130.88|2
HBA|Hobart|AU|-42.84|147.51|1|t
ASP|Alice Springs|AU|-23.81|133.90|1|t
AKL|Auckland|NZ|-37.01|174.79|4
WLG|Wellington|NZ|-41.33|174.81|2
CHC|Christchurch|NZ|-43.49|172.53|2
ZQN|Queenstown|NZ|-45.02|168.74|1|t
NAN|Nadi|FJ|-17.76|177.44|2|t
PPT|Papeete|PF|-17.55|-149.61|2|t
NOU|Nouméa|NC|-22.01|166.21|1|t
POM|Port Moresby|PG|-9.44|147.22|1
RAR|Rarotonga|CK|-21.20|-159.81|1|t
`;

  const SIZE_NAMES = ['', 'Regional', 'Small city', 'Mid-size', 'Large hub', 'Mega hub'];

  const AIRPORTS = AIRPORT_TABLE.trim().split('\n').map((line, i) => {
    const f = line.split('|');
    const country = f[2];
    const c = COUNTRIES[country];
    if (!c) throw new Error('Unknown country ' + country + ' for ' + f[0]);
    return {
      i, code: f[0], city: f[1], country, lat: +f[3], lon: +f[4], size: +f[5],
      tourist: (f[6] || '').includes('t'), region: f[7] || c[1]
    };
  });

  // Aircraft catalog. price in USD, range km, speed km/h, burn = kg fuel per km,
  // crew = crew cost per block hour, mh = maintenance per block hour (default 40 + 4/seat),
  // lvl = airline level needed.
  const AIRCRAFT = [
    { id: 'c208', name: 'Cessna 208 Caravan', maker: 'Cessna', cls: 'Bush plane', seats: 12, range: 1700, speed: 340, burn: 0.32, crew: 120, price: 180e3, lvl: 1 },
    { id: 'dhc6', name: 'DHC-6 Twin Otter', maker: 'De Havilland', cls: 'Bush plane', seats: 19, range: 1400, speed: 300, burn: 0.48, crew: 150, price: 260e3, lvl: 1 },
    { id: 'b190', name: 'Beechcraft 1900D', maker: 'Beechcraft', cls: 'Commuter', seats: 19, range: 2200, speed: 500, burn: 0.62, crew: 180, price: 360e3, lvl: 1 },
    { id: 'at72', name: 'ATR 72-600', maker: 'ATR', cls: 'Turboprop', seats: 70, range: 1500, speed: 510, burn: 1.45, crew: 600, price: 2.2e6, lvl: 2 },
    { id: 'dh8d', name: 'Dash 8 Q400', maker: 'De Havilland', cls: 'Turboprop', seats: 78, range: 2000, speed: 560, burn: 1.8, crew: 650, price: 2.6e6, lvl: 2 },
    { id: 'e175', name: 'Embraer E175', maker: 'Embraer', cls: 'Regional jet', seats: 78, range: 3700, speed: 830, burn: 2.4, crew: 800, price: 4.6e6, lvl: 3 },
    { id: 'crj9', name: 'CRJ900', maker: 'Bombardier', cls: 'Regional jet', seats: 90, range: 2900, speed: 830, burn: 2.6, crew: 850, price: 4.8e6, lvl: 3 },
    { id: 'bcs3', name: 'Airbus A220-300', maker: 'Airbus', cls: 'Narrowbody', seats: 140, range: 6200, speed: 830, burn: 3.0, crew: 1300, price: 9e6, lvl: 3 },
    { id: 'b738', name: 'Boeing 737-800', maker: 'Boeing', cls: 'Narrowbody', seats: 175, range: 5400, speed: 840, burn: 4.1, crew: 1500, price: 12e6, lvl: 4 },
    { id: 'a20n', name: 'Airbus A320neo', maker: 'Airbus', cls: 'Narrowbody', seats: 180, range: 6300, speed: 830, burn: 3.6, crew: 1550, price: 13.5e6, lvl: 4 },
    { id: 'b752', name: 'Boeing 757-200', maker: 'Boeing', cls: 'Narrowbody', seats: 200, range: 7200, speed: 850, burn: 5.2, crew: 1700, price: 12e6, lvl: 4 },
    { id: 'b38m', name: 'Boeing 737 MAX 8', maker: 'Boeing', cls: 'Narrowbody', seats: 178, range: 6500, speed: 840, burn: 3.5, crew: 1500, price: 14.5e6, lvl: 5 },
    { id: 'a21n', name: 'Airbus A321XLR', maker: 'Airbus', cls: 'Long-range narrowbody', seats: 210, range: 8700, speed: 830, burn: 4.2, crew: 1750, price: 18e6, lvl: 5 },
    { id: 'b763', name: 'Boeing 767-300ER', maker: 'Boeing', cls: 'Widebody', seats: 260, range: 11000, speed: 850, burn: 6.6, crew: 2600, price: 21e6, lvl: 5 },
    { id: 'a339', name: 'Airbus A330-900neo', maker: 'Airbus', cls: 'Widebody', seats: 290, range: 13300, speed: 870, burn: 6.4, crew: 2900, price: 30e6, lvl: 6 },
    { id: 'b789', name: 'Boeing 787-9', maker: 'Boeing', cls: 'Widebody', seats: 296, range: 14000, speed: 900, burn: 6.0, crew: 2900, price: 34e6, lvl: 6 },
    { id: 'a359', name: 'Airbus A350-900', maker: 'Airbus', cls: 'Widebody', seats: 325, range: 15000, speed: 905, burn: 6.6, crew: 3200, price: 40e6, lvl: 7 },
    { id: 'b77w', name: 'Boeing 777-300ER', maker: 'Boeing', cls: 'Heavy widebody', seats: 396, range: 13600, speed: 905, burn: 8.8, crew: 3700, price: 46e6, lvl: 7 },
    { id: 'b748', name: 'Boeing 747-8', maker: 'Boeing', cls: 'Jumbo', seats: 410, range: 14300, speed: 920, burn: 10.2, crew: 3900, price: 48e6, lvl: 7 },
    { id: 'a388', name: 'Airbus A380-800', maker: 'Airbus', cls: 'Superjumbo', seats: 555, range: 15000, speed: 900, burn: 12.4, crew: 5000, price: 68e6, lvl: 8 },
    { id: 'conc', name: 'Concorde', maker: 'Aérospatiale/BAC', cls: 'Supersonic', seats: 100, range: 7200, speed: 2150, burn: 17, crew: 4500, price: 60e6, lvl: 8, premium: 2.6, mh: 2400 }
  ];

  const LEVELS = [
    { name: 'Startup', pax: 0 },
    { name: 'Commuter', pax: 4000 },
    { name: 'Regional', pax: 25000 },
    { name: 'National', pax: 120000 },
    { name: 'Major', pax: 500000 },
    { name: 'International', pax: 2500000 },
    { name: 'Global Carrier', pax: 7500000 },
    { name: 'Legend', pax: 20000000 }
  ];

  // Fictional rival airlines. hubs are preferences; size drives starting network.
  const RIVALS = [
    { id: 'orion', name: 'Orion Global', code: 'OG', color: '#9fb4c8', hubs: ['DFW', 'LHR', 'HKG', 'ATL'], value: 650e6, growth: 0.0011, routes: 46, maxRoutes: 150, types: ['b789', 'a20n', 'b77w'], rep: 66 },
    { id: 'halcyon', name: 'Halcyon Air', code: 'HY', color: '#c49bff', hubs: ['DEN', 'AMS', 'SEA'], value: 260e6, growth: 0.0016, routes: 28, maxRoutes: 100, types: ['b738', 'a339'], rep: 60 },
    { id: 'coral', name: 'Coralwing', code: 'CW', color: '#3fd0c0', hubs: ['SIN', 'SYD', 'BKK'], value: 140e6, growth: 0.0019, routes: 20, maxRoutes: 80, types: ['a20n', 'b789'], rep: 63 },
    { id: 'skarven', name: 'Skarven Nordic', code: 'SK', color: '#7cc7ff', hubs: ['CPH', 'OSL', 'HEL'], value: 70e6, growth: 0.0022, routes: 14, maxRoutes: 60, types: ['bcs3', 'a339'], rep: 58 },
    { id: 'condesa', name: 'Condesa Andina', code: 'CA', color: '#ff9f5a', hubs: ['BOG', 'LIM', 'GRU'], value: 38e6, growth: 0.0026, routes: 10, maxRoutes: 50, types: ['a20n', 'b763'], rep: 55 },
    { id: 'local', name: 'Lakeshore Hopper', code: 'LH', color: '#ff6f7d', hubs: [], value: 6e6, growth: 0.0035, routes: 3, maxRoutes: 30, types: ['at72', 'e175'], rep: 52, local: true }
  ];

  const AIRLINE_NAMES = ['Kestrel Airways', 'Prairie Wind Air', 'Larkspur Airlines', 'Bluegill Air', 'Northbound Airways', 'Silverline Air', 'Redtail Airlines', 'Bright Harbor Air'];
  const LIVERY_COLORS = ['#f5c518', '#ff5d4a', '#4fb3ff', '#3ddc97', '#ff9a3c', '#ff6fd8', '#eef2f4', '#a58bff'];

  const data = { REGIONS, COUNTRIES, AIRPORTS, AIRCRAFT, LEVELS, RIVALS, SIZE_NAMES, AIRLINE_NAMES, LIVERY_COLORS };
  data.AIRCRAFT_BY_ID = Object.fromEntries(AIRCRAFT.map(a => [a.id, a]));
  data.AIRPORT_BY_CODE = Object.fromEntries(AIRPORTS.map(a => [a.code, a]));

  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  else root.DATA = data;
})(typeof window !== 'undefined' ? window : globalThis);
