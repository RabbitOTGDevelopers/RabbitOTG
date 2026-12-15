/// Categories use the same ids as the worker skills on the website, so a task can be matched to workers.
class Category {
  final String id, label, icon;
  const Category(this.id, this.label, this.icon);
}

const categories = <Category>[
  Category('events', 'Event helper', '🎪'),
  Category('photo', 'Photography', '📷'),
  Category('cleaning', 'Cleaning', '🧹'),
  Category('moving', 'Moving & lifting', '📦'),
  Category('delivery', 'Delivery', '🛵'),
  Category('hospitality', 'Hospitality', '🍽️'),
  Category('retail', 'Retail', '🛍️'),
  Category('home', 'Home help', '🏠'),
  Category('elder', 'Elderly care', '🤝'),
  Category('tutor', 'Home tutoring', '📚'),
  Category('other', 'Something else', '✨'),
];

String categoryLabel(String id) => categories.firstWhere((c) => c.id == id, orElse: () => categories.last).label;

const districts = <String>[
  'Central and Western',
  'Wan Chai',
  'Eastern',
  'Southern',
  'Yau Tsim Mong',
  'Sham Shui Po',
  'Kowloon City',
  'Wong Tai Sin',
  'Kwun Tong',
  'Kwai Tsing',
  'Tsuen Wan',
  'Tuen Mun',
  'Yuen Long',
  'North',
  'Tai Po',
  'Sha Tin',
  'Sai Kung',
  'Islands',
];

/// Limits mirrored from the server (lib/app/api.js). The server checks them again.
const minPriceHkd = 50, maxPriceHkd = 5000, maxDaysAhead = 6;

/// The website: worker registration (/#join) and the privacy statement (/#privacy).
const siteUrl = 'https://rabbitotg.com';

/// Version of the privacy statement the app's consent box refers to. Keep equal to picsVersion in public/js/config.js.
const picsVersion = '2026-11-v3';
