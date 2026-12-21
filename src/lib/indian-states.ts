export interface IndianStateEntry {
  name: string;
  kind: 'State' | 'Union Territory';
  gstCode: string;
}

/**
 * Industry-standard A–Z sorted list of all 28 Indian States and 8 Union Territories (36 total),
 * aligned with GSTN / RBI / Razorpay standard state registries.
 */
export const INDIAN_STATE_ENTRIES: readonly IndianStateEntry[] = [
  { name: 'Andaman and Nicobar Islands', kind: 'Union Territory', gstCode: '35' },
  { name: 'Andhra Pradesh', kind: 'State', gstCode: '37' },
  { name: 'Arunachal Pradesh', kind: 'State', gstCode: '12' },
  { name: 'Assam', kind: 'State', gstCode: '18' },
  { name: 'Bihar', kind: 'State', gstCode: '10' },
  { name: 'Chandigarh', kind: 'Union Territory', gstCode: '04' },
  { name: 'Chhattisgarh', kind: 'State', gstCode: '22' },
  { name: 'Dadra and Nagar Haveli and Daman and Diu', kind: 'Union Territory', gstCode: '26' },
  { name: 'Delhi (NCT)', kind: 'Union Territory', gstCode: '07' },
  { name: 'Goa', kind: 'State', gstCode: '30' },
  { name: 'Gujarat', kind: 'State', gstCode: '24' },
  { name: 'Haryana', kind: 'State', gstCode: '06' },
  { name: 'Himachal Pradesh', kind: 'State', gstCode: '02' },
  { name: 'Jammu and Kashmir', kind: 'Union Territory', gstCode: '01' },
  { name: 'Jharkhand', kind: 'State', gstCode: '20' },
  { name: 'Karnataka', kind: 'State', gstCode: '29' },
  { name: 'Kerala', kind: 'State', gstCode: '32' },
  { name: 'Ladakh', kind: 'Union Territory', gstCode: '38' },
  { name: 'Lakshadweep', kind: 'Union Territory', gstCode: '31' },
  { name: 'Madhya Pradesh', kind: 'State', gstCode: '23' },
  { name: 'Maharashtra', kind: 'State', gstCode: '27' },
  { name: 'Manipur', kind: 'State', gstCode: '14' },
  { name: 'Meghalaya', kind: 'State', gstCode: '17' },
  { name: 'Mizoram', kind: 'State', gstCode: '15' },
  { name: 'Nagaland', kind: 'State', gstCode: '13' },
  { name: 'Odisha', kind: 'State', gstCode: '21' },
  { name: 'Puducherry', kind: 'Union Territory', gstCode: '34' },
  { name: 'Punjab', kind: 'State', gstCode: '03' },
  { name: 'Rajasthan', kind: 'State', gstCode: '08' },
  { name: 'Sikkim', kind: 'State', gstCode: '11' },
  { name: 'Tamil Nadu', kind: 'State', gstCode: '33' },
  { name: 'Telangana', kind: 'State', gstCode: '36' },
  { name: 'Tripura', kind: 'State', gstCode: '16' },
  { name: 'Uttar Pradesh', kind: 'State', gstCode: '09' },
  { name: 'Uttarakhand', kind: 'State', gstCode: '05' },
  { name: 'West Bengal', kind: 'State', gstCode: '19' },
] as const;

export const INDIAN_STATES_AND_UTS: readonly string[] = INDIAN_STATE_ENTRIES.map(
  (entry) => entry.name
);
