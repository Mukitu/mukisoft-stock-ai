export const DSE_CSE_SECTORS: Record<string, string[]> = {
  'Pharmaceuticals & Chemicals': [
    'SQURPHARMA', 'RENATA', 'BXPHARMA', 'ACI', 'ACIFORMULA', 'ACMEPL',
    'BEACONPHAR', 'ORIONPHARM', 'ORIONINFU', 'IBNSINA', 'MARICO', 'RECKITTBEN',
    'KOHINOOR', 'NAVANAPHAR', 'PHARMAID', 'JHRML', 'WATACHEM',
  ],
  Bank: [
    'BRACBANK', 'CITYBANK', 'DUTCHBANGL', 'EBL', 'PUBALIBANK', 'PRIMEBANK',
    'MTB', 'UCB', 'BANKASIA', 'DHAKABANK', 'IFIC', 'JAMUNABANK',
    'NCCBANK', 'TRUSTBANK', 'UTTARABANK', 'ISLAMIBANK', 'ABBANK', 'NBL',
  ],
  Telecommunication: ['GP', 'ROBI', 'BSCPLC'],
  Engineering: [
    'WALTONHIL', 'BSRMSTEEL', 'BSRMLTD', 'GPHISPAT', 'SINGERBD', 'RUNNERAUTO',
    'BBSCABLES', 'BDLAMPS', 'IFADAUTOS', 'KDSALTD', 'MIRAKHTER', 'NAHEEACP',
    'NPOLYMER', 'RENWICKJA', 'SSSTEEL', 'AFTABAUTO',
  ],
  'Fuel & Power': [
    'UPGDCL', 'SUMITPOWER', 'MJLBD', 'JAMUNAOIL', 'MPETROLEUM', 'PADMAOIL',
    'LINDEBD', 'POWERGRID', 'DOREENPWR', 'INTRACO', 'DESCO', 'TITASGAS',
  ],
  'Food & Allied': [
    'BATBC', 'OLYMPIC', 'UNILEVERCL', 'AMCL(PRAN)', 'APEXFOODS',
    'FINEFOODS', 'FUWANGFOOD', 'LOVELLO', 'RDFOOD', 'GHAIL',
  ],
  'IT Sector': [
    'AAMRANET', 'AAMRATECH', 'AGNISYSL', 'BDCOM', 'DAFODILCOM',
    'EGEN', 'GENEXIL', 'ITC',
  ],
  'Financial Institutions (NBFI)': ['LANKABAFIN', 'IDLC', 'DBH', 'IPDC', 'ICB'],
  'Textile & Garments': [
    'SQUARETEXT', 'ENVOYTEX', 'MALEKSPIN', 'MATINSPINN', 'ARGONDENIM',
    'ACFL', 'ESQUIRENIT', 'HRTEX', 'SAIHAMTEX', 'SONARGAON',
  ],
  'Cement & Ceramics': [
    'LHB', 'HEIDELBCEM', 'CONFIDCEM', 'CROWNCEMNT', 'PREMIERCEM',
    'RAKCERAMIC', 'MONNOCERA', 'FUWANGCER',
  ],
  Insurance: [
    'DELTALIFE', 'GREENDELT', 'RELIANCINS', 'PRAGATIINS', 'PRAGATILIF',
    'PIONEERINS', 'EASTLAND', 'NITOLINS', 'SONALILIFE',
  ],
  'Services & Real Estate': [
    'BSC', 'EHL', 'SAIFPOWER', 'SAMORITA', 'SAPORTL',
  ],
  'Travel & Leisure': [
    'PENINSULA', 'SEAPEARL', 'UNIQUEHRL',
  ],
  'Tannery & Footwear': [
    'APEXFOOT', 'BATASHOE', 'FORTUNE', 'LEGACYFOOT', 'SAMATALETH',
  ],
  'Paper, Printing & Packaging': [
    'BPML', 'HAKKANIPUL', 'KPPL', 'MONOSPOOL', 'PAPERPROC', 'SONALIPAPR',
  ],
  Miscellaneous: [
    'AMANFEED', 'ARAMIT', 'BERGERPBL', 'BEXIMCO', 'GQBALLPEN',
    'KBPPWBIL', 'MIRACLEIND', 'NFML', 'SAVAREFR', 'SINOBANGLA', 'USMANIAGL',
  ],
};

export const ALL_SYMBOLS: string[] = Array.from(
  new Set(Object.values(DSE_CSE_SECTORS).flat())
).sort();

export function findSectorBySymbol(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  for (const [sector, symbols] of Object.entries(DSE_CSE_SECTORS)) {
    if (symbols.includes(upper)) return sector;
  }
  return 'DSE / CSE Equity';
}
