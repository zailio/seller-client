// Category pictures shipped with the main site: https://aajteq.com/categories/<slug>.webp (300 px, ~26 KB).
// Copied from ../client lib/categoryImages.js (keep the set in sync). Always an ABSOLUTE aajteq.com URL.
import { MAIN_ORIGIN } from './config';

const FILES = new Set([
  'automotive',
  'ayurvedic_herbal_wellness',
  'baby_products',
  'bags_accessories',
  'baking_cooking_supplies',
  'beauty_health',
  'books',
  'cameras_photography',
  'collectibles_hobbies',
  'computers_peripherals',
  'craft_supplies',
  'dairy_eggs',
  'digital_goods_software',
  'drones_rc_vehicles',
  'educational_supplies',
  'electronics',
  'ethnic_traditional_wear',
  'fashion',
  'fitness',
  'food_confectionery',
  'furniture',
  'gaming',
  'garden_outdoors',
  'gifts_novelties',
  'grocery_food',
  'handicrafts_handloom',
  'health_foods_nutrition',
  'home_appliances',
  'home_audio_theatre',
  'home_improvement',
  'home_kitchen',
  'innerwear_sleepwear_swimwear',
  'jewelry_accessories',
  'kids_clothing_fashion',
  'kitchen_appliances',
  'medical_devices_healthcare',
  'musical_instruments',
  'musical_instruments_audio',
  'nuts_dried_fruits',
  'office_supplies',
  'party_event_supplies',
  'personal_care',
  'pet_supplies',
  'power_charging',
  'religious_spiritual_pooja',
  'security_surveillance',
  'smart_home_devices',
  'sports_outdoors',
  'stationery',
  'televisions_displays',
  'toys_games',
  'travel_luggage',
  'watches_wearables',
  'wearable_technology',
  'wedding_supplies',
]);

export const categoryImageSlug = (name = '') => String(name)
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\s+/g, '_');

/** https://aajteq.com/categories/<slug>.webp for a known category, otherwise ''. */
export function categoryImageUrl(name) {
  const slug = categoryImageSlug(name);
  return slug && FILES.has(slug) ? `${MAIN_ORIGIN}/categories/${slug}.webp` : '';
}
