(function (root) {
  'use strict';

  // Nominal compound annual rates from the FHFA purchase-only house price index,
  // seasonally adjusted, 1991 Q1 (index = 100) through 2026 Q2. 35.25 years.
  // This is history, including the bust and the 2020-22 spike. It is not a forecast.
  // Cities are the FHFA top-100 metros and divisions, assigned to the first state in the name.
  // ins is the Insurify average annual homeowners premium for $300,000 of dwelling
  // coverage and a $1,000 deductible, as of October 21, 2026. Flood is not included.
  // A published city figure replaces the state figure. Ventura uses the Oxnard figure.
  var DWELLING = 300000;
  var SPAN = { from: '1991Q1', to: '2026Q2', years: 35.25 };

  var STATES = {
    AK: { name: 'Alaska', rate: 4.07 , ins: 1320 },
    AL: { name: 'Alabama', rate: 3.83 , ins: 3408 },
    AR: { name: 'Arkansas', rate: 3.78 , ins: 3552 },
    AZ: { name: 'Arizona', rate: 5.03 , ins: 2184 },
    CA: { name: 'California', rate: 4.14 , ins: 2040 },
    CO: { name: 'Colorado', rate: 5.56 , ins: 3240 },
    CT: { name: 'Connecticut', rate: 3.35 , ins: 1980 },
    DC: { name: 'District of Columbia', rate: 5.24 , ins: 1200 },
    DE: { name: 'Delaware', rate: 3.60 , ins: 1272 },
    FL: { name: 'Florida', rate: 4.94 , ins: 6408 },
    GA: { name: 'Georgia', rate: 4.19 , ins: 2496 },
    HI: { name: 'Hawaii', rate: 4.16 , ins: 1488 },
    IA: { name: 'Iowa', rate: 3.86 , ins: 2508 },
    ID: { name: 'Idaho', rate: 5.48 , ins: 1728 },
    IL: { name: 'Illinois', rate: 3.48 , ins: 2568 },
    IN: { name: 'Indiana', rate: 3.81 , ins: 2220 },
    KS: { name: 'Kansas', rate: 4.12 , ins: 3996 },
    KY: { name: 'Kentucky', rate: 4.08 , ins: 3252 },
    LA: { name: 'Louisiana', rate: 3.76 , ins: 5028 },
    MA: { name: 'Massachusetts', rate: 4.57 , ins: 1956 },
    MD: { name: 'Maryland', rate: 3.77 , ins: 1944 },
    ME: { name: 'Maine', rate: 4.64 , ins: 1200 },
    MI: { name: 'Michigan', rate: 3.96 , ins: 2256 },
    MN: { name: 'Minnesota', rate: 4.26 , ins: 2676 },
    MO: { name: 'Missouri', rate: 4.08 , ins: 2904 },
    MS: { name: 'Mississippi', rate: 3.43 , ins: 3348 },
    MT: { name: 'Montana', rate: 5.85 , ins: 2664 },
    NC: { name: 'North Carolina', rate: 4.29 , ins: 3192 },
    ND: { name: 'North Dakota', rate: 4.44 , ins: 2664 },
    NE: { name: 'Nebraska', rate: 4.27 , ins: 4044 },
    NH: { name: 'New Hampshire', rate: 4.58 , ins: 1188 },
    NJ: { name: 'New Jersey', rate: 4.31 , ins: 1224 },
    NM: { name: 'New Mexico', rate: 4.07 , ins: 3264 },
    NV: { name: 'Nevada', rate: 4.24 , ins: 1308 },
    NY: { name: 'New York', rate: 4.22 , ins: 1356 },
    OH: { name: 'Ohio', rate: 3.69 , ins: 1716 },
    OK: { name: 'Oklahoma', rate: 3.88 , ins: 5556 },
    OR: { name: 'Oregon', rate: 5.36 , ins: 1320 },
    PA: { name: 'Pennsylvania', rate: 3.85 , ins: 1272 },
    RI: { name: 'Rhode Island', rate: 4.30 , ins: 2364 },
    SC: { name: 'South Carolina', rate: 4.36 , ins: 2700 },
    SD: { name: 'South Dakota', rate: 4.66 , ins: 2736 },
    TN: { name: 'Tennessee', rate: 4.55 , ins: 3096 },
    TX: { name: 'Texas', rate: 4.32 , ins: 4668 },
    UT: { name: 'Utah', rate: 5.78 , ins: 1524 },
    VA: { name: 'Virginia', rate: 4.23 , ins: 1656 },
    VT: { name: 'Vermont', rate: 4.38 , ins: 984 },
    WA: { name: 'Washington', rate: 5.13 , ins: 1404 },
    WI: { name: 'Wisconsin', rate: 4.51 , ins: 1512 },
    WV: { name: 'West Virginia', rate: 3.58 , ins: 1536 },
    WY: { name: 'Wyoming', rate: 5.03 , ins: 1704 },
    US: { name: 'United States', rate: 4.26 , ins: 2808 }
  };

  var CITIES = {
    AL: [
      { id: '13820', name: 'Birmingham', rate: 3.99, fhfa: 'Birmingham, AL' },
    ],
    AR: [
      { id: '30780', name: 'Little Rock', rate: 3.46, fhfa: 'Little Rock-North Little Rock-Conway, AR' },
    ],
    AZ: [
      { id: '38060', name: 'Phoenix', rate: 5.32, fhfa: 'Phoenix-Mesa-Chandler, AZ' },
      { id: '46060', name: 'Tucson', rate: 4.48, fhfa: 'Tucson, AZ' },
    ],
    CA: [
      { id: '12540', name: 'Bakersfield', rate: 3.36, ins: 1824, fhfa: 'Bakersfield-Delano, CA' },
      { id: '23420', name: 'Fresno', rate: 3.88, ins: 2028, fhfa: 'Fresno, CA' },
      { id: '40140', name: 'Inland Empire', rate: 4.07, ins: 2196, fhfa: 'Riverside-San Bernardino-Ontario, CA' },
      { id: '31084', name: 'Los Angeles', rate: 4.33, ins: 2400, fhfa: 'Los Angeles-Long Beach-Glendale, CA (MSAD)' },
      { id: '36084', name: 'Oakland', rate: 4.40, fhfa: 'Oakland-Fremont-Berkeley, CA (MSAD)' },
      { id: '11244', name: 'Orange County', rate: 4.84, fhfa: 'Anaheim-Santa Ana-Irvine, CA (MSAD)' },
      { id: '40900', name: 'Sacramento', rate: 3.68, ins: 1788, fhfa: 'Sacramento-Roseville-Folsom, CA' },
      { id: '41740', name: 'San Diego', rate: 4.87, ins: 1896, fhfa: 'San Diego-Chula Vista-Carlsbad, CA' },
      { id: '41884', name: 'San Francisco', rate: 4.76, ins: 1812, fhfa: 'San Francisco-San Mateo-Redwood City, CA (MSAD)' },
      { id: '41940', name: 'San Jose', rate: 4.91, ins: 1632, fhfa: 'San Jose-Sunnyvale-Santa Clara, CA' },
      { id: '44700', name: 'Stockton', rate: 3.59, ins: 1824, fhfa: 'Stockton-Lodi, CA' },
      { id: '37100', name: 'Ventura', rate: 4.14, ins: 1920, fhfa: 'Oxnard-Thousand Oaks-Ventura, CA' },
    ],
    CO: [
      { id: '17820', name: 'Colorado Springs', rate: 5.00, fhfa: 'Colorado Springs, CO' },
      { id: '19740', name: 'Denver', rate: 5.71, fhfa: 'Denver-Aurora-Centennial, CO' },
    ],
    CT: [
      { id: '25540', name: 'Hartford', rate: 3.03, fhfa: 'Hartford-West Hartford-East Hartford, CT' },
      { id: '14860', name: 'Stamford', rate: 3.78, fhfa: 'Bridgeport-Stamford-Danbury, CT' },
    ],
    DC: [
      { id: '47764', name: 'Washington', rate: 4.10, fhfa: 'Washington, DC-MD (MSAD)' },
    ],
    DE: [
      { id: '48864', name: 'Wilmington', rate: 3.51, fhfa: 'Wilmington, DE-MD-NJ (MSAD)' },
    ],
    FL: [
      { id: '22744', name: 'Fort Lauderdale', rate: 5.18, fhfa: 'Fort Lauderdale-Pompano Beach-Sunrise, FL (MSAD)' },
      { id: '15980', name: 'Fort Myers', rate: 4.19, ins: 8688, fhfa: 'Cape Coral-Fort Myers, FL' },
      { id: '27260', name: 'Jacksonville', rate: 4.80, ins: 4020, fhfa: 'Jacksonville, FL' },
      { id: '29460', name: 'Lakeland', rate: 4.50, fhfa: 'Lakeland-Winter Haven, FL' },
      { id: '33124', name: 'Miami', rate: 6.07, ins: 15360, fhfa: 'Miami-Miami Beach-Kendall, FL (MSAD)' },
      { id: '36740', name: 'Orlando', rate: 4.56, ins: 5256, fhfa: 'Orlando-Kissimmee-Sanford, FL' },
      { id: '35840', name: 'Sarasota', rate: 4.91, fhfa: 'North Port-Bradenton-Sarasota, FL' },
      { id: '41304', name: 'St. Petersburg', rate: 5.54, fhfa: 'St. Petersburg-Clearwater-Largo, FL (MSAD)' },
      { id: '45294', name: 'Tampa', rate: 4.99, ins: 6180, fhfa: 'Tampa, FL (MSAD)' },
      { id: '48424', name: 'West Palm Beach', rate: 5.32, fhfa: 'West Palm Beach-Boca Raton-Delray Beach, FL (MSAD)' },
    ],
    GA: [
      { id: '12054', name: 'Atlanta', rate: 4.19, fhfa: 'Atlanta-Sandy Springs-Roswell, GA (MSAD)' },
      { id: '31924', name: 'Marietta', rate: 4.41, fhfa: 'Marietta, GA (MSAD)' },
    ],
    IA: [
      { id: '19780', name: 'Des Moines', rate: 3.73, fhfa: 'Des Moines-West Des Moines, IA' },
    ],
    ID: [
      { id: '14260', name: 'Boise', rate: 5.80, fhfa: 'Boise City, ID' },
    ],
    IL: [
      { id: '16984', name: 'Chicago', rate: 3.63, fhfa: 'Chicago-Naperville-Schaumburg, IL (MSAD)' },
      { id: '20994', name: 'Elgin', rate: 3.29, fhfa: 'Elgin, IL (MSAD)' },
    ],
    IN: [
      { id: '26900', name: 'Indianapolis', rate: 3.80, fhfa: 'Indianapolis-Carmel-Greenwood, IN' },
    ],
    KS: [
      { id: '28140', name: 'Kansas City', rate: 4.30, fhfa: 'Kansas City, MO-KS' },
    ],
    KY: [
      { id: '31140', name: 'Louisville', rate: 4.18, fhfa: 'Louisville/Jefferson County, KY-IN' },
    ],
    LA: [
      { id: '12940', name: 'Baton Rouge', rate: 3.72, ins: 4764, fhfa: 'Baton Rouge, LA' },
      { id: '35380', name: 'New Orleans', rate: 4.20, ins: 8388, fhfa: 'New Orleans-Metairie, LA' },
    ],
    MA: [
      { id: '14454', name: 'Boston', rate: 4.78, fhfa: 'Boston, MA (MSAD)' },
      { id: '15764', name: 'Cambridge', rate: 4.76, fhfa: 'Cambridge-Newton-Framingham, MA (MSAD)' },
      { id: '49340', name: 'Worcester', rate: 4.14, fhfa: 'Worcester, MA' },
    ],
    MD: [
      { id: '12580', name: 'Baltimore', rate: 3.82, fhfa: 'Baltimore-Columbia-Towson, MD' },
      { id: '23224', name: 'Bethesda', rate: 3.85, fhfa: 'Frederick-Gaithersburg-Bethesda, MD (MSAD)' },
    ],
    MI: [
      { id: '19804', name: 'Detroit', rate: 3.68, fhfa: 'Detroit-Dearborn-Livonia, MI (MSAD)' },
      { id: '47664', name: 'Detroit suburbs', rate: 3.77, fhfa: 'Warren-Troy-Farmington Hills, MI (MSAD)' },
      { id: '24340', name: 'Grand Rapids', rate: 4.42, fhfa: 'Grand Rapids-Wyoming-Kentwood, MI' },
    ],
    MN: [
      { id: '33460', name: 'Minneapolis', rate: 4.22, fhfa: 'Minneapolis-St. Paul-Bloomington, MN-WI' },
    ],
    MO: [
      { id: '28140', name: 'Kansas City', rate: 4.30, fhfa: 'Kansas City, MO-KS' },
      { id: '41180', name: 'St. Louis', rate: 3.88, fhfa: 'St. Louis, MO-IL' },
    ],
    NC: [
      { id: '16740', name: 'Charlotte', rate: 4.51, fhfa: 'Charlotte-Concord-Gastonia, NC-SC' },
      { id: '24660', name: 'Greensboro', rate: 3.60, fhfa: 'Greensboro-High Point, NC' },
      { id: '39580', name: 'Raleigh', rate: 4.42, fhfa: 'Raleigh-Cary, NC' },
    ],
    NE: [
      { id: '36540', name: 'Omaha', rate: 4.23, fhfa: 'Omaha, NE-IA' },
    ],
    NJ: [
      { id: '15804', name: 'Camden', rate: 3.85, fhfa: 'Camden, NJ (MSAD)' },
      { id: '29484', name: 'Central Jersey', rate: 4.51, fhfa: 'Lakewood-New Brunswick, NJ (MSAD)' },
      { id: '35084', name: 'Newark', rate: 4.37, fhfa: 'Newark, NJ (MSAD)' },
    ],
    NM: [
      { id: '10740', name: 'Albuquerque', rate: 4.04, fhfa: 'Albuquerque, NM' },
    ],
    NV: [
      { id: '29820', name: 'Las Vegas', rate: 4.01, fhfa: 'Las Vegas-Henderson-North Las Vegas, NV' },
    ],
    NY: [
      { id: '10580', name: 'Albany', rate: 3.56, fhfa: 'Albany-Schenectady-Troy, NY' },
      { id: '15380', name: 'Buffalo', rate: 3.88, fhfa: 'Buffalo-Cheektowaga, NY' },
      { id: '35004', name: 'Long Island', rate: 4.78, fhfa: 'Nassau County-Suffolk County, NY (MSAD)' },
      { id: '35614', name: 'New York', rate: 4.48, fhfa: 'New York-Jersey City-White Plains, NY-NJ (MSAD)' },
      { id: '40380', name: 'Rochester', rate: 3.38, fhfa: 'Rochester, NY' },
    ],
    OH: [
      { id: '17140', name: 'Cincinnati', rate: 3.85, fhfa: 'Cincinnati, OH-KY-IN' },
      { id: '17410', name: 'Cleveland', rate: 3.43, fhfa: 'Cleveland, OH' },
      { id: '18140', name: 'Columbus', rate: 4.21, fhfa: 'Columbus, OH' },
      { id: '19430', name: 'Dayton', rate: 3.29, fhfa: 'Dayton-Kettering-Beavercreek, OH' },
    ],
    OK: [
      { id: '36420', name: 'Oklahoma City', rate: 4.03, ins: 6228, fhfa: 'Oklahoma City, OK' },
      { id: '46140', name: 'Tulsa', rate: 3.93, ins: 4980, fhfa: 'Tulsa, OK' },
    ],
    OR: [
      { id: '38900', name: 'Portland', rate: 5.37, fhfa: 'Portland-Vancouver-Hillsboro, OR-WA' },
    ],
    PA: [
      { id: '10900', name: 'Allentown', rate: 3.66, fhfa: 'Allentown-Bethlehem-Easton, PA-NJ' },
      { id: '37964', name: 'Philadelphia', rate: 4.21, fhfa: 'Philadelphia, PA (MSAD)' },
      { id: '33874', name: 'Philadelphia suburbs', rate: 3.88, fhfa: 'Montgomery County-Bucks County-Chester County, PA (MSAD)' },
      { id: '38300', name: 'Pittsburgh', rate: 3.98, fhfa: 'Pittsburgh, PA' },
    ],
    RI: [
      { id: '39300', name: 'Providence', rate: 4.32, fhfa: 'Providence-Warwick, RI-MA' },
    ],
    SC: [
      { id: '16700', name: 'Charleston', rate: 5.67, fhfa: 'Charleston-North Charleston, SC' },
      { id: '17900', name: 'Columbia', rate: 3.80, fhfa: 'Columbia, SC' },
      { id: '24860', name: 'Greenville', rate: 4.52, fhfa: 'Greenville-Anderson-Greer, SC' },
    ],
    TN: [
      { id: '28940', name: 'Knoxville', rate: 4.75, fhfa: 'Knoxville, TN' },
      { id: '32820', name: 'Memphis', rate: 3.32, fhfa: 'Memphis, TN-MS-AR' },
      { id: '34980', name: 'Nashville', rate: 5.17, fhfa: 'Nashville-Davidson--Murfreesboro--Franklin, TN' },
    ],
    TX: [
      { id: '12420', name: 'Austin', rate: 5.59, ins: 3180, fhfa: 'Austin-Round Rock-San Marcos, TX' },
      { id: '19124', name: 'Dallas', rate: 4.33, ins: 5148, fhfa: 'Dallas-Plano-Irving, TX (MSAD)' },
      { id: '21340', name: 'El Paso', rate: 3.65, ins: 2280, fhfa: 'El Paso, TX' },
      { id: '23104', name: 'Fort Worth', rate: 4.20, fhfa: 'Fort Worth-Arlington-Grapevine, TX (MSAD)' },
      { id: '26420', name: 'Houston', rate: 4.24, ins: 6084, fhfa: 'Houston-Pasadena-The Woodlands, TX' },
      { id: '41700', name: 'San Antonio', rate: 4.34, ins: 3576, fhfa: 'San Antonio-New Braunfels, TX' },
    ],
    UT: [
      { id: '39340', name: 'Provo', rate: 5.58, fhfa: 'Provo-Orem-Lehi, UT' },
      { id: '41620', name: 'Salt Lake City', rate: 6.06, fhfa: 'Salt Lake City-Murray, UT' },
    ],
    VA: [
      { id: '11694', name: 'Northern Virginia', rate: 4.28, fhfa: 'Arlington-Alexandria-Reston, VA-WV (MSAD)' },
      { id: '40060', name: 'Richmond', rate: 4.34, fhfa: 'Richmond, VA' },
      { id: '47260', name: 'Virginia Beach', rate: 4.15, fhfa: 'Virginia Beach-Chesapeake-Norfolk, VA-NC' },
    ],
    WA: [
      { id: '21794', name: 'Everett', rate: 4.93, fhfa: 'Everett, WA (MSAD)' },
      { id: '42644', name: 'Seattle', rate: 5.32, fhfa: 'Seattle-Bellevue-Kent, WA (MSAD)' },
      { id: '45104', name: 'Tacoma', rate: 5.18, fhfa: 'Tacoma-Lakewood, WA (MSAD)' },
    ],
    WI: [
      { id: '33340', name: 'Milwaukee', rate: 4.43, fhfa: 'Milwaukee-Waukesha, WI' },
    ],
  };

  // Property-tax presets: the Census ACS 2024 effective rate on owner-occupied homes. Where a cap keeps long-time
  // owners' bills low (AR, AZ, FL, MI, NM, OK, SC), it is raised to what a new buyer pays, from the same study as
  // CITY_TAX. District of Columbia has no statewide preset.
  var TAX = {
    CA: [{ id: 'CA', label: 'California', rate: 1.10, growth: 'prop13' }, { id: 'CA-eff', label: 'California, average bill', rate: 0.71, growth: 'prop13' }],
    AK: [{ id: 'AK', label: 'Alaska', rate: 0.94, growth: 'market' }],
    AL: [{ id: 'AL', label: 'Alabama', rate: 0.37, growth: 'market' }],
    AR: [{ id: 'AR', label: 'Arkansas', rate: 0.80, growth: 'market' }],
    AZ: [{ id: 'AZ', label: 'Arizona', rate: 1.00, growth: 'market' }],
    CO: [{ id: 'CO', label: 'Colorado', rate: 0.55, growth: 'market' }],
    CT: [{ id: 'CT', label: 'Connecticut', rate: 1.78, growth: 'market' }],
    DC: [{ id: 'DC', label: 'District of Columbia', rate: null, growth: 'market' }],
    DE: [{ id: 'DE', label: 'Delaware', rate: 0.54, growth: 'market' }],
    FL: [{ id: 'FL', label: 'Florida', rate: 1.64, growth: 'market' }],
    GA: [{ id: 'GA', label: 'Georgia', rate: 0.79, growth: 'market' }],
    HI: [{ id: 'HI', label: 'Hawaii', rate: 0.27, growth: 'market' }],
    IA: [{ id: 'IA', label: 'Iowa', rate: 1.33, growth: 'market' }],
    ID: [{ id: 'ID', label: 'Idaho', rate: 0.50, growth: 'market' }],
    IL: [{ id: 'IL', label: 'Illinois', rate: 1.92, growth: 'market' }],
    IN: [{ id: 'IN', label: 'Indiana', rate: 0.76, growth: 'market' }],
    KS: [{ id: 'KS', label: 'Kansas', rate: 1.21, growth: 'market' }],
    KY: [{ id: 'KY', label: 'Kentucky', rate: 0.74, growth: 'market' }],
    LA: [{ id: 'LA', label: 'Louisiana', rate: 0.55, growth: 'market' }],
    MA: [{ id: 'MA', label: 'Massachusetts', rate: 1.14, growth: 'market' }],
    MD: [{ id: 'MD', label: 'Maryland', rate: 0.92, growth: 'market' }],
    ME: [{ id: 'ME', label: 'Maine', rate: 0.98, growth: 'market' }],
    MI: [{ id: 'MI', label: 'Michigan', rate: 1.79, growth: 'market' }],
    MN: [{ id: 'MN', label: 'Minnesota', rate: 1.00, growth: 'market' }],
    MO: [{ id: 'MO', label: 'Missouri', rate: 0.89, growth: 'market' }],
    MS: [{ id: 'MS', label: 'Mississippi', rate: 0.58, growth: 'market' }],
    MT: [{ id: 'MT', label: 'Montana', rate: 0.72, growth: 'market' }],
    NC: [{ id: 'NC', label: 'North Carolina', rate: 0.66, growth: 'market' }],
    ND: [{ id: 'ND', label: 'North Dakota', rate: 0.92, growth: 'market' }],
    NE: [{ id: 'NE', label: 'Nebraska', rate: 1.44, growth: 'market' }],
    NH: [{ id: 'NH', label: 'New Hampshire', rate: 1.50, growth: 'market' }],
    NJ: [{ id: 'NJ', label: 'New Jersey', rate: 2.23, growth: 'market' }],
    NM: [{ id: 'NM', label: 'New Mexico', rate: 1.02, growth: 'market' }],
    NV: [{ id: 'NV', label: 'Nevada', rate: 0.50, growth: 'market' }],
    NY: [{ id: 'NY', label: 'New York', rate: 1.46, growth: 'market' }],
    OH: [{ id: 'OH', label: 'Ohio', rate: 1.36, growth: 'market' }],
    OK: [{ id: 'OK', label: 'Oklahoma', rate: 1.08, growth: 'market' }],
    OR: [{ id: 'OR', label: 'Oregon', rate: 0.81, growth: 'market' }],
    PA: [{ id: 'PA', label: 'Pennsylvania', rate: 1.26, growth: 'market' }],
    RI: [{ id: 'RI', label: 'Rhode Island', rate: 1.12, growth: 'market' }],
    SC: [{ id: 'SC', label: 'South Carolina', rate: 0.55, growth: 'market' }],
    SD: [{ id: 'SD', label: 'South Dakota', rate: 1.00, growth: 'market' }],
    TN: [{ id: 'TN', label: 'Tennessee', rate: 0.52, growth: 'market' }],
    TX: [{ id: 'TX', label: 'Texas', rate: 1.68, growth: 'market' }],
    UT: [{ id: 'UT', label: 'Utah', rate: 0.48, growth: 'market' }],
    VA: [{ id: 'VA', label: 'Virginia', rate: 0.78, growth: 'market' }],
    VT: [{ id: 'VT', label: 'Vermont', rate: 1.51, growth: 'market' }],
    WA: [{ id: 'WA', label: 'Washington', rate: 0.84, growth: 'market' }],
    WI: [{ id: 'WI', label: 'Wisconsin', rate: 1.32, growth: 'market' }],
    WV: [{ id: 'WV', label: 'West Virginia', rate: 0.51, growth: 'market' }],
    WY: [{ id: 'WY', label: 'Wyoming', rate: 0.53, growth: 'market' }],
    US: [{ id: 'US', label: 'U.S. median', rate: 1.02, growth: 'market' }],
  };

  // Rent growth: BLS CPI rent of primary residence (CUUR____SEHA), annual average 1990 to 2025, 35 years.
  // 2025 averages 11 months, since October 2025 was never collected. rate is nominal %/yr; real is over
  // CPI-U all items (2.61%/yr over the same years). A metro uses its own index where BLS has it back to
  // 1990; anywhere else uses its Census region.
  var RENT_CPI = {
    US: { name: 'the U.S.', rate: 3.27, real: 0.65 },
    NE: { name: 'the Northeast', rate: 3.19, real: 0.56 },
    MW: { name: 'the Midwest', rate: 2.94, real: 0.32 },
    S: { name: 'the South', rate: 3.32, real: 0.69 },
    W: { name: 'the West', rate: 3.45, real: 0.82 },
    BOS: { name: 'Boston', rate: 3.24, real: 0.61 },
    NYC: { name: 'New York', rate: 3.36, real: 0.73 },
    PHL: { name: 'Philadelphia', rate: 2.84, real: 0.22 },
    CHI: { name: 'Chicago', rate: 3.22, real: 0.59 },
    DET: { name: 'Detroit', rate: 2.76, real: 0.14 },
    STL: { name: 'St. Louis', rate: 2.59, real: -0.02 },
    MIA: { name: 'Miami', rate: 4.04, real: 1.39 },
    DFW: { name: 'Dallas-Fort Worth', rate: 3.37, real: 0.74 },
    HOU: { name: 'Houston', rate: 3.25, real: 0.63 },
    LA: { name: 'Los Angeles', rate: 3.37, real: 0.74 },
    SF: { name: 'the Bay Area', rate: 3.54, real: 0.91 }
  };
  var REGION = {};
  'CT ME MA NH RI VT NJ NY PA'.split(' ').forEach(function (c) { REGION[c] = 'NE'; });
  'IL IN MI OH WI IA KS MN MO NE ND SD'.split(' ').forEach(function (c) { REGION[c] = 'MW'; });
  'DE DC FL GA MD NC SC VA WV AL KY MS TN AR LA OK TX'.split(' ').forEach(function (c) { REGION[c] = 'S'; });
  'AZ CO ID MT NV NM UT WY AK CA HI OR WA'.split(' ').forEach(function (c) { REGION[c] = 'W'; });
  var RENT_METRO = [
    [/^(Boston|Cambridge-Newton)/, 'BOS'],
    [/^(New York|Newark|Nassau)/, 'NYC'],
    [/^(Philadelphia|Camden|Wilmington)/, 'PHL'],
    [/^(Chicago|Elgin)/, 'CHI'],
    [/^(Detroit|Warren-Troy)/, 'DET'],
    [/^St\. Louis/, 'STL'],
    [/^(Miami|Fort Lauderdale|West Palm)/, 'MIA'],
    [/^(Dallas|Fort Worth)/, 'DFW'],
    [/^Houston/, 'HOU'],
    [/^(Los Angeles|Anaheim)/, 'LA'],
    [/^(San Francisco|Oakland|San Jose)/, 'SF']
  ];

  function rentGrowth(code, city) {
    var i;
    if (city && city.fhfa) {
      for (i = 0; i < RENT_METRO.length; i++) {
        if (RENT_METRO[i][0].test(city.fhfa)) return RENT_CPI[RENT_METRO[i][1]];
      }
    }
    return RENT_CPI[REGION[code] || 'US'];
  }

  // Land share of a single-family property's value: FHFA Working Paper 19-01 (Davis, Larson, Oliner, Shui),
  // version 4.0, June 2024, panel year 2022. Metros use their CBSA; a metro division uses its parent CBSA.
  // Only the building depreciates, so this sets how much of the price a landlord can write off.
  var LAND_STATE = { AK: 0.258, AL: 0.190, AR: 0.205, AZ: 0.303, CA: 0.580, CO: 0.358, CT: 0.425, DC: 0.560, DE: 0.282, FL: 0.380, GA: 0.230, HI: 0.600, IA: 0.240, ID: 0.306, IL: 0.289, IN: 0.206, KS: 0.218, KY: 0.165, LA: 0.225, MA: 0.509, MD: 0.370, ME: 0.302, MI: 0.245, MN: 0.317, MO: 0.188, MS: 0.188, MT: 0.284, NC: 0.236, ND: 0.152, NE: 0.208, NH: 0.435, NJ: 0.432, NM: 0.213, NV: 0.278, NY: 0.416, OH: 0.240, OK: 0.225, OR: 0.407, PA: 0.243, RI: 0.458, SC: 0.232, SD: 0.171, TN: 0.221, TX: 0.295, US: 0.399, UT: 0.404, VA: 0.355, VT: 0.253, WA: 0.445, WI: 0.231, WV: 0.182, WY: 0.154 };
  var LAND_CITY = { '10580': 0.175, '10740': 0.231, '10900': 0.226, '11244': 0.677, '11694': 0.433, '12054': 0.247, '12420': 0.414, '12540': 0.240, '12580': 0.364, '12940': 0.238, '13820': 0.249, '14260': 0.386, '14454': 0.554, '14860': 0.535, '15380': 0.154, '15764': 0.554, '15804': 0.275, '15980': 0.338, '16700': 0.330, '16740': 0.259, '16984': 0.308, '17140': 0.233, '17410': 0.279, '17820': 0.238, '17900': 0.186, '18140': 0.245, '19124': 0.314, '19430': 0.206, '19740': 0.392, '19780': 0.241, '19804': 0.272, '20994': 0.308, '21340': 0.228, '21794': 0.517, '22744': 0.466, '23104': 0.314, '23224': 0.433, '23420': 0.276, '24340': 0.213, '24660': 0.200, '24860': 0.168, '25540': 0.335, '26420': 0.288, '26900': 0.198, '27260': 0.308, '28140': 0.228, '28940': 0.163, '29460': 0.209, '29484': 0.458, '29820': 0.262, '30780': 0.197, '31084': 0.677, '31140': 0.171, '31924': 0.247, '32820': 0.189, '33124': 0.466, '33340': 0.264, '33460': 0.336, '33874': 0.275, '34980': 0.302, '35004': 0.458, '35084': 0.458, '35380': 0.276, '35614': 0.458, '35840': 0.405, '36084': 0.593, '36420': 0.234, '36540': 0.212, '36740': 0.283, '37100': 0.505, '37964': 0.275, '38060': 0.319, '38300': 0.217, '38900': 0.455, '39300': 0.435, '39340': 0.447, '39580': 0.255, '40060': 0.221, '40140': 0.481, '40380': 0.171, '40900': 0.346, '41180': 0.212, '41304': 0.422, '41620': 0.465, '41700': 0.230, '41740': 0.611, '41884': 0.593, '41940': 0.684, '42644': 0.517, '44700': 0.363, '45104': 0.517, '45294': 0.422, '46060': 0.271, '46140': 0.235, '47260': 0.342, '47664': 0.272, '47764': 0.433, '48424': 0.466, '48864': 0.275, '49340': 0.337 };

  // S&P 500 total return over the same years as the house prices, 1991 to 2025 (Damodaran, histretSP):
  // 12.58% a year on average and 11.12% compounded, which a 16% volatility reproduces.
  var STOCK_HISTORY = { expected: 12.6, vol: 16, compound: 11.1,
    note: 'What the S&P 500 did from 1991 to 2025: 12.6% in an average year, 11.1% a year compounded, which 16% swings reproduce.' };

  // Stocks, forecast: building blocks, the method behind published capital market assumptions (AQR, "2026 Capital
  // Market Assumptions"): dividend yield + real earnings growth, valuations held flat. Shiller's S&P data
  // (shillerdata.com) through September 2026: dividend yield 1.1%; real growth of 10-year-average earnings 4.0% over
  // the last 25 years, taken halfway back to the 1.9% since 1881, so 3.0%; payout view 4.0%. Earnings view: half of
  // the 2.5% earnings yield (CAPE 39.5), grown, plus 1.9%: 3.3%. Averaged: 3.7% a year after inflation. Plus the
  // 10-year breakeven inflation rate, 2.2% (FRED T10YIE, November 2026): 6.0% compounded. The S&P 500's real
  // returns swung 19% a year from 1928 to 2025, so the average year is (1.060)e^(0.19^2/2) - 1 = 7.9%. Forecasts
  // made this way from data published at the time beat the historical average 10 and 20 years ahead on every
  // month since 1906; 8 in 10 decades still landed 6.5 points below to 8.1 above them.
  var STOCK_FORECAST = { expected: 7.9, vol: 19, compound: 6.0, real: 3.7, inflation: 2.2, asOf: 'November 2026',
    note: "7.9% is a forecast for November 2026, not the past. The S&P 500 pays 1.1% in dividends and its earnings grow about 3.0% a year after inflation, averaged with a second forecast from its 2.5% earnings yield, with prices as high as they are now. That grows about 3.7% a year after inflation, 6.0% before. The past's 10% came with 3.7% dividends and prices that tripled against earnings.",
    swings: "19% is how much the S&P 500's yearly returns varied after inflation from 1928 to 2025. Since 1950 it was 17%." };

  // Gross yield (a year of rent / value) of single-family houses at a typical price: Zillow ZORI and ZHVI, both
  // single-family only, November 2026. All-homes figures mix in apartments and read about 15% too low.
  // States are their metros, larger ones weighing more, at the state's own typical price. `shared` marks an
  // FHFA division that uses its whole metro's figures. Homes for rent still tend to be plainer than homes for
  // sale. A house priced away from the typical value does not keep the same yield: rent rises with price^0.85.
  var RENT = {
    US: { y: 0.0735, anchor: 362784 },
    AK: { y: 0.0750, anchor: 406240 },
    AL: { y: 0.0790, anchor: 234789 },
    AR: { y: 0.0751, anchor: 219924 },
    AZ: { y: 0.0626, anchor: 420038 },
    CA: { y: 0.0538, anchor: 780599 },
    CO: { y: 0.0589, anchor: 532202 },
    CT: { y: 0.0715, anchor: 469464 },
    DC: { y: 0.0578, anchor: 716132 },
    DE: { y: 0.0622, anchor: 400466 },
    FL: { y: 0.0738, anchor: 393374 },
    GA: { y: 0.0742, anchor: 326675 },
    HI: { y: 0.0433, anchor: 969134 },
    IA: { y: 0.0774, anchor: 235824 },
    ID: { y: 0.0535, anchor: 468410 },
    IL: { y: 0.0818, anchor: 296833 },
    IN: { y: 0.0760, anchor: 254858 },
    KS: { y: 0.0732, anchor: 244193 },
    KY: { y: 0.0737, anchor: 227184 },
    LA: { y: 0.0867, anchor: 212087 },
    MA: { y: 0.0616, anchor: 669595 },
    MD: { y: 0.0714, anchor: 433401 },
    ME: { y: 0.0718, anchor: 397830 },
    MI: { y: 0.0793, anchor: 255721 },
    MN: { y: 0.0769, anchor: 348035 },
    MO: { y: 0.0675, anchor: 264812 },
    MS: { y: 0.0922, anchor: 191708 },
    MT: { y: 0.0561, anchor: 462335 },
    NC: { y: 0.0723, anchor: 328950 },
    ND: { y: 0.0743, anchor: 289267 },
    NE: { y: 0.0747, anchor: 274259 },
    NH: { y: 0.0646, anchor: 520813 },
    NJ: { y: 0.0851, anchor: 588535 },
    NM: { y: 0.0790, anchor: 313472 },
    NV: { y: 0.0598, anchor: 451500 },
    NY: { y: 0.0603, anchor: 495896 },
    OH: { y: 0.0791, anchor: 246414 },
    OK: { y: 0.0800, anchor: 219394 },
    OR: { y: 0.0590, anchor: 490709 },
    PA: { y: 0.0728, anchor: 283327 },
    RI: { y: 0.0687, anchor: 512178 },
    SC: { y: 0.0766, anchor: 303058 },
    SD: { y: 0.0642, anchor: 313182 },
    TN: { y: 0.0703, anchor: 327906 },
    TX: { y: 0.0828, anchor: 293362 },
    UT: { y: 0.0512, anchor: 532402 },
    VA: { y: 0.0648, anchor: 414968 },
    VT: { y: 0.0786, anchor: 389265 },
    WA: { y: 0.0575, anchor: 587140 },
    WI: { y: 0.0617, anchor: 334895 },
    WV: { y: 0.0988, anchor: 175281 },
    WY: { y: 0.0545, anchor: 362129 }
  };

  var CITY_RENT = {
    '13820': { y: 0.0711, anchor: 259292 },
    '30780': { y: 0.0741, anchor: 226182 },
    '38060': { y: 0.0615, anchor: 444939 },
    '46060': { y: 0.0664, anchor: 341641 },
    '12540': { y: 0.0747, anchor: 358990 },
    '23420': { y: 0.0700, anchor: 408597 },
    '40140': { y: 0.0634, anchor: 586926 },
    '31084': { y: 0.0526, anchor: 1005316 },
    '36084': { y: 0.0413, anchor: 1209094, shared: true },
    '11244': { y: 0.0526, anchor: 1005316, shared: true },
    '40900': { y: 0.0576, anchor: 574681 },
    '41740': { y: 0.0503, anchor: 991559 },
    '41884': { y: 0.0413, anchor: 1209094 },
    '41940': { y: 0.0340, anchor: 1656392 },
    '44700': { y: 0.0655, anchor: 519593 },
    '37100': { y: 0.0537, anchor: 895287 },
    '17820': { y: 0.0619, anchor: 445357 },
    '19740': { y: 0.0601, anchor: 569941 },
    '25540': { y: 0.0721, anchor: 416262 },
    '14860': { y: 0.0628, anchor: 774817 },
    '47764': { y: 0.0616, anchor: 606798 },
    '48864': { y: 0.0684, anchor: 390658, shared: true },
    '22744': { y: 0.0716, anchor: 567350, shared: true },
    '15980': { y: 0.0720, anchor: 349836 },
    '27260': { y: 0.0685, anchor: 355646 },
    '29460': { y: 0.0831, anchor: 294829 },
    '33124': { y: 0.0716, anchor: 567350 },
    '36740': { y: 0.0739, anchor: 393979 },
    '35840': { y: 0.0732, anchor: 422661 },
    '41304': { y: 0.0763, anchor: 369506, shared: true },
    '45294': { y: 0.0763, anchor: 369506 },
    '48424': { y: 0.0716, anchor: 567350, shared: true },
    '12054': { y: 0.0710, anchor: 375843 },
    '31924': { y: 0.0710, anchor: 375843, shared: true },
    '19780': { y: 0.0707, anchor: 295018 },
    '16984': { y: 0.0802, anchor: 370713 },
    '20994': { y: 0.0802, anchor: 370713, shared: true },
    '26900': { y: 0.0764, anchor: 292069 },
    '31140': { y: 0.0711, anchor: 278197 },
    '12940': { y: 0.0852, anchor: 248573 },
    '35380': { y: 0.0877, anchor: 252331 },
    '14454': { y: 0.0570, anchor: 755073 },
    '15764': { y: 0.0570, anchor: 755073, shared: true },
    '49340': { y: 0.0704, anchor: 478223 },
    '12580': { y: 0.0718, anchor: 401799 },
    '23224': { y: 0.0616, anchor: 606798, shared: true },
    '19804': { y: 0.0749, anchor: 257038 },
    '47664': { y: 0.0749, anchor: 257038, shared: true },
    '24340': { y: 0.0777, anchor: 350155 },
    '33460': { y: 0.0759, anchor: 390783 },
    '28140': { y: 0.0634, anchor: 323608 },
    '41180': { y: 0.0708, anchor: 274969 },
    '16740': { y: 0.0678, anchor: 378719 },
    '24660': { y: 0.0809, anchor: 262476 },
    '39580': { y: 0.0588, anchor: 426106 },
    '36540': { y: 0.0773, anchor: 303110 },
    '15804': { y: 0.0684, anchor: 390658, shared: true },
    '29484': { y: 0.0579, anchor: 749479, shared: true },
    '35084': { y: 0.0579, anchor: 749479, shared: true },
    '10740': { y: 0.0738, anchor: 346617 },
    '29820': { y: 0.0609, anchor: 434192 },
    '10580': { y: 0.0781, anchor: 366644 },
    '15380': { y: 0.0820, anchor: 280869 },
    '35004': { y: 0.0579, anchor: 749479, shared: true },
    '35614': { y: 0.0579, anchor: 749479 },
    '40380': { y: 0.0899, anchor: 274532 },
    '17140': { y: 0.0802, anchor: 311549 },
    '17410': { y: 0.0801, anchor: 253041 },
    '18140': { y: 0.0708, anchor: 345060 },
    '36420': { y: 0.0761, anchor: 241690 },
    '46140': { y: 0.0767, anchor: 251127 },
    '38900': { y: 0.0589, anchor: 542109 },
    '10900': { y: 0.0733, anchor: 360750 },
    '37964': { y: 0.0684, anchor: 390658 },
    '33874': { y: 0.0684, anchor: 390658, shared: true },
    '38300': { y: 0.0907, anchor: 220595 },
    '39300': { y: 0.0687, anchor: 527833 },
    '16700': { y: 0.0705, anchor: 430394 },
    '17900': { y: 0.0868, anchor: 252418 },
    '24860': { y: 0.0715, anchor: 307718 },
    '28940': { y: 0.0661, anchor: 362452 },
    '32820': { y: 0.0792, anchor: 238472 },
    '34980': { y: 0.0616, anchor: 449852 },
    '12420': { y: 0.0653, anchor: 411533 },
    '19124': { y: 0.0782, anchor: 354797 },
    '21340': { y: 0.0891, anchor: 233876 },
    '23104': { y: 0.0782, anchor: 354797, shared: true },
    '26420': { y: 0.0858, anchor: 301381 },
    '41700': { y: 0.0800, anchor: 270887 },
    '39340': { y: 0.0504, anchor: 544536 },
    '41620': { y: 0.0519, anchor: 565571 },
    '11694': { y: 0.0616, anchor: 606798, shared: true },
    '40060': { y: 0.0674, anchor: 390571 },
    '47260': { y: 0.0727, anchor: 373461 },
    '21794': { y: 0.0539, anchor: 734549, shared: true },
    '42644': { y: 0.0539, anchor: 734549 },
    '45104': { y: 0.0539, anchor: 734549, shared: true },
    '33340': { y: 0.0545, anchor: 392177 }
  };

  // Property tax by metro, % of value a year: `live` for a home its new owner lives in, `rent` for a single-family
  // rental. `live` is the main county's effective rate (Census ACS 2024, by the Tax Foundation), or the largest
  // city's rate on a newly bought home where a cap keeps long-time owners' bills low (AZ, AR, CA, FL, NM, OK:
  // Lincoln Institute 50-State Property Tax Comparison, 2025). Michigan's caps lift a new buyer's bill too; the
  // 1.5 times here is an assumption. `rent` multiplies by RENTAL_TAX, the study's rental-to-homeowner ratio, except
  // where a single rented house is taxed like a home: Tennessee (some counties disagree), New York, Ohio (small
  // credit lost), Boston, and Providence. It measures apartment buildings, so elsewhere it is a stand-in.
  var CITY_TAX = {
    '13820': { live: 0.58, rent: 1.08 },
    '30780': { live: 1.12, rent: 1.36 },
    '38060': { live: 1.04, rent: 1.12 },
    '46060': { live: 0.95, rent: 1.02 },
    '12540': { live: 1.14, rent: 1.14 },
    '23420': { live: 1.27, rent: 1.27 },
    '40140': { live: 1.18, rent: 1.18 },
    '31084': { live: 1.18, rent: 1.18 },
    '36084': { live: 1.27, rent: 1.27 },
    '11244': { live: 1.18, rent: 1.18 },
    '40900': { live: 1.13, rent: 1.13 },
    '41740': { live: 1.24, rent: 1.24 },
    '41884': { live: 1.18, rent: 1.18 },
    '41940': { live: 1.27, rent: 1.27 },
    '44700': { live: 1.18, rent: 1.18 },
    '37100': { live: 1.18, rent: 1.18 },
    '17820': { live: 0.45, rent: 0.45 },
    '19740': { live: 0.47, rent: 0.47 },
    '25540': { live: 1.91, rent: 1.91 },
    '14860': { live: 1.17, rent: 1.17 },
    '47764': { live: 0.60, rent: 0.60 },
    '48864': { live: 0.72, rent: 0.72 },
    '22744': { live: 1.68, rent: 1.84 },
    '15980': { live: 1.64, rent: 1.80 },
    '27260': { live: 1.50, rent: 1.65 },
    '29460': { live: 1.64, rent: 1.80 },
    '33124': { live: 1.68, rent: 1.84 },
    '36740': { live: 1.64, rent: 1.80 },
    '35840': { live: 1.64, rent: 1.80 },
    '41304': { live: 1.75, rent: 1.93 },
    '45294': { live: 1.75, rent: 1.93 },
    '48424': { live: 1.68, rent: 1.84 },
    '12054': { live: 0.89, rent: 1.53 },
    '31924': { live: 0.69, rent: 1.19 },
    '19780': { live: 1.57, rent: 1.60 },
    '14260': { live: 0.53, rent: 0.72 },
    '16984': { live: 1.73, rent: 1.78 },
    '20994': { live: 2.18, rent: 2.25 },
    '26900': { live: 0.89, rent: 1.73 },
    '28140': { live: 1.13, rent: 1.13 },
    '31140': { live: 0.85, rent: 0.85 },
    '12940': { live: 0.63, rent: 0.87 },
    '35380': { live: 0.57, rent: 0.79 },
    '14454': { live: 1.02, rent: 1.02 },
    '15764': { live: 1.01, rent: 1.01 },
    '49340': { live: 1.25, rent: 1.25 },
    '12580': { live: 0.96, rent: 1.02 },
    '23224': { live: 0.85, rent: 0.90 },
    '19804': { live: 2.21, rent: 2.67 },
    '47664': { live: 1.88, rent: 2.27 },
    '24340': { live: 1.58, rent: 1.91 },
    '33460': { live: 1.10, rent: 1.34 },
    '41180': { live: 1.14, rent: 1.14 },
    '16740': { live: 0.69, rent: 0.69 },
    '24660': { live: 0.83, rent: 0.83 },
    '39580': { live: 0.69, rent: 0.69 },
    '36540': { live: 1.62, rent: 1.67 },
    '15804': { live: 2.47, rent: 2.47 },
    '29484': { live: 1.99, rent: 1.99 },
    '35084': { live: 2.10, rent: 2.10 },
    '10740': { live: 1.43, rent: 1.47 },
    '29820': { live: 0.52, rent: 0.52 },
    '10580': { live: 1.70, rent: 1.70 },
    '15380': { live: 1.72, rent: 1.72 },
    '35004': { live: 1.72, rent: 1.72 },
    '35614': { live: 1.84, rent: 1.84 },
    '40380': { live: 2.41, rent: 2.41 },
    '17140': { live: 1.51, rent: 1.56 },
    '17410': { live: 1.89, rent: 1.95 },
    '18140': { live: 1.53, rent: 1.58 },
    '19430': { live: 1.73, rent: 1.78 },
    '36420': { live: 1.30, rent: 1.37 },
    '46140': { live: 1.42, rent: 1.49 },
    '38900': { live: 1.02, rent: 1.02 },
    '10900': { live: 1.42, rent: 1.42 },
    '37964': { live: 0.85, rent: 1.24 },
    '33874': { live: 1.29, rent: 1.29 },
    '38300': { live: 1.47, rent: 1.47 },
    '39300': { live: 1.19, rent: 1.19 },
    '16700': { live: 0.40, rent: 1.31 },
    '17900': { live: 0.64, rent: 2.10 },
    '24860': { live: 0.51, rent: 1.67 },
    '28940': { live: 0.44, rent: 0.44 },
    '32820': { live: 0.97, rent: 0.97 },
    '34980': { live: 0.57, rent: 0.57 },
    '12420': { live: 1.31, rent: 1.62 },
    '19124': { live: 1.45, rent: 2.28 },
    '21340': { live: 1.80, rent: 2.47 },
    '23104': { live: 1.54, rent: 2.29 },
    '26420': { live: 1.50, rent: 2.40 },
    '41700': { live: 1.55, rent: 2.39 },
    '39340': { live: 0.43, rent: 0.43 },
    '41620': { live: 0.50, rent: 0.50 },
    '11694': { live: 0.95, rent: 0.95 },
    '40060': { live: 0.68, rent: 0.68 },
    '47260': { live: 0.78, rent: 0.78 },
    '21794': { live: 0.72, rent: 0.72 },
    '42644': { live: 0.76, rent: 0.76 },
    '45104': { live: 0.85, rent: 0.85 },
    '33340': { live: 1.82, rent: 1.98 }
  };
  // How much more a rented single-family house pays than one its owner lives in.
  var RENTAL_TAX = { AL: 1.86, AR: 1.21, AZ: 1.07, FL: 1.10, GA: 1.72, IA: 1.02, ID: 1.35, IL: 1.03, IN: 1.94, KS: 1.12, LA: 1.38, MD: 1.06, ME: 1.05, MI: 1.21, MN: 1.22, MS: 1.99, NE: 1.03, NM: 1.03, OH: 1.03, OK: 1.05, SC: 3.28, SD: 1.18, TX: 1.60, WI: 1.09, WV: 2.15 };

  // Insurance and upkeep follow the building, not the land under it. Coverage is the building's share of the
  // price (FHFA land shares), and never under the $300,000 that Insurify quotes, since a cheap house still
  // costs that much to rebuild. Upkeep averages 1% of the price nationwide, spread by building share.
  function insuranceFor(at, price) {
    if (!at || !(at.ins > 0) || !(price > 0)) return 0;
    var land = at.landShare != null ? at.landShare : LAND_STATE.US;
    return at.ins * Math.max(1, price * (1 - land) / DWELLING);
  }

  function upkeepRate(at) {
    var land = at && at.landShare != null ? at.landShare : LAND_STATE.US;
    return Math.round(100 * (1 - land) / (1 - LAND_STATE.US)) / 100;
  }

  function taxFor(at, rental) {
    var row = TAX[at.code] && TAX[at.code][0];
    var own = at.city && CITY_TAX[at.city.id];
    var rate = own ? (rental ? own.rent : own.live)
      : row && row.rate != null ? row.rate * (rental ? RENTAL_TAX[at.code] || 1 : 1) : null;
    return { rate: rate, growth: row ? row.growth : 'market', from: own ? 'city' : 'state' };
  }

  // Metros with their own rent figure, once each.
  function ranked() {
    var seen = {};
    var out = [];
    Object.keys(CITIES).forEach(function (code) {
      CITIES[code].forEach(function (city) {
        if (code === 'KS' && city.id === '28140') return; // Kansas City is ranked under Missouri, its main county's state.
        if (!CITY_RENT[city.id] || CITY_RENT[city.id].shared || seen[city.id]) return;
        seen[city.id] = true;
        out.push(place(code, city.id));
      });
    });
    return out;
  }

  function rentBasis(code, cityId) {
    if (cityId && CITY_RENT[cityId]) return CITY_RENT[cityId];
    return RENT[code] || RENT.US;
  }

  function options() {
    var list = TAX.CA.slice();
    var codes = Object.keys(STATES).filter(function (code) { return code !== 'CA' && code !== 'US'; });
    codes.sort(function (a, b) { return STATES[a].name < STATES[b].name ? -1 : 1; });
    codes.forEach(function (code) { TAX[code].forEach(function (row) { list.push(row); }); });
    TAX.US.forEach(function (row) { list.push(row); });
    return list.map(function (row) {
      var market = row.id.indexOf('CA') === 0 ? 'CA' : row.id;
      return { id: row.id, label: row.label, taxRate: row.rate, taxGrowth: row.growth, market: market };
    });
  }

  function cities(code) {
    return CITIES[code] ? CITIES[code].slice() : [];
  }

  function place(code, cityId) {
    var state = STATES[code];
    if (!state) return null;
    var list = CITIES[code] || [];
    var i;
    var rent = rentBasis(code, cityId);
    if (cityId) {
      for (i = 0; i < list.length; i++) {
        if (list[i].id === cityId) {
          return {
            kind: 'city',
            rate: list[i].rate,
            ins: list[i].ins || state.ins,
            insFrom: list[i].ins ? 'city' : 'state',
            grossYield: rent.y,
            yieldAnchor: rent.anchor,
            rentCpi: rentGrowth(code, list[i]),
            landShare: LAND_CITY[list[i].id] != null ? LAND_CITY[list[i].id] : LAND_STATE[code],
            landFrom: LAND_CITY[list[i].id] != null ? 'city' : 'state',
            city: list[i],
            state: state,
            code: code
          };
        }
      }
    }
    rent = RENT[code] || RENT.US;
    return {
      kind: 'state',
      rate: state.rate,
      ins: state.ins,
      insFrom: 'state',
      grossYield: rent.y,
      yieldAnchor: rent.anchor,
      rentCpi: rentGrowth(code, null),
      landShare: LAND_STATE[code] != null ? LAND_STATE[code] : LAND_STATE.US,
      landFrom: 'state',
      city: null,
      state: state,
      code: code
    };
  }

  root.HomeMarkets = {
    SPAN: SPAN,
    DWELLING: DWELLING,
    STATES: STATES,
    CITIES: CITIES,
    RENT_CPI: RENT_CPI,
    STOCK_HISTORY: STOCK_HISTORY,
    STOCK_FORECAST: STOCK_FORECAST,
    options: options,
    cities: cities,
    insuranceFor: insuranceFor,
    upkeepRate: upkeepRate,
    taxFor: taxFor,
    ranked: ranked,
    place: place
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
