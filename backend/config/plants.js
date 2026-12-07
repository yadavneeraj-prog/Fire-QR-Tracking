// Plant list shown in the signup dropdown. Edit names here if needed.
const PLANTS = [
  'Jhajjar Plant-1',
  'Jhajjar Plant-2',
  'Kasna (Greater Noida)',
  'Dehradun',
  'Rajpura',
  'Sri City',
  'Supa',
  'Pune',
];

// Starting master lists for every new plant (editable in the app with the 3-dot menus).
const DEFAULT_SHOPS = ['Moulding Shop', 'Press Shop', 'Paint Shop', 'HEX Shop', 'Copper Shop', 'Assembly', 'Stores', 'Dispatch & FG', 'Tool Room', 'Utility', 'Admin & Offices'];
const DEFAULT_TYPES = ['ABC', 'CO2', 'Mechanical Foam', 'Water', 'Clean Agent', 'Hose Box', 'Fire Hydrant'];
const DEFAULT_CAPS = ['2KG', '4.5KG', '5KG', '6.5KG', '9KG', '10KG', '9L', '50L'];
const SPARE_STORE = { shop: 'Stores', name: 'Fire spare rack' };

// Inspection zones (days since QR generation / last check / return from refill)
const DEFAULT_YELLOW_AFTER = 5; // day 0..5 green, no notification
const DEFAULT_RED_AT = 10;      // day 6..9 yellow (in-app), day 10+ red (pop-up + mail)

// "Jhajjar Plant-1" -> "1" (used in IDs like AMB/U1/ABC/10/001)
const unitNo = (plant) => (plant.match(/\d/) || ['0'])[0];

module.exports = { PLANTS, DEFAULT_SHOPS, DEFAULT_TYPES, DEFAULT_CAPS, SPARE_STORE, DEFAULT_YELLOW_AFTER, DEFAULT_RED_AT, unitNo };
