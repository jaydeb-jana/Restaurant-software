import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeGuestStorefrontSubtitle,
  buildQrHeroMeta,
  filterQrMenuItems,
} from './qr-menu-helpers';

test('sanitizeGuestStorefrontSubtitle hides internal RasoiOS workspace boilerplate', () => {
  assert.equal(
    sanitizeGuestStorefrontSubtitle('', "Official RasoiOS workspace for Jaydeb's Restaurant."),
    ''
  );
  assert.equal(
    sanitizeGuestStorefrontSubtitle(
      'Authentic Bengali & North Indian Kitchen',
      "Official RasoiOS workspace for Jaydeb's Restaurant."
    ),
    'Authentic Bengali & North Indian Kitchen'
  );
  assert.equal(
    sanitizeGuestStorefrontSubtitle('', 'Slow-cooked wood-fired kebabs and regional classics.'),
    'Slow-cooked wood-fired kebabs and regional classics.'
  );
});

test('buildQrHeroMeta omits empty location and formats table eyebrow cleanly', () => {
  const metaEmptyCity = buildQrHeroMeta({
    tableNumber: '6',
    zone: 'Main Hall',
    address: '',
    city: '',
    businessHours: '11:00 AM – 11:00 PM',
  });
  assert.equal(metaEmptyCity.eyebrow, 'Table 6 · Main Hall');
  assert.equal(metaEmptyCity.location, '');
  assert.equal(metaEmptyCity.hours, '11:00 AM – 11:00 PM');

  const metaWithAddress = buildQrHeroMeta({
    tableNumber: 'Table 12',
    zone: 'Terrace',
    address: '24 Park Street, Kolkata',
    city: 'Kolkata',
    businessHours: '12:00 PM – 11:30 PM',
  });
  assert.equal(metaWithAddress.eyebrow, 'Table 12 · Terrace');
  assert.equal(metaWithAddress.location, '24 Park Street, Kolkata');
});

test('filterQrMenuItems filters accurately by category, dietary preference, and search text', () => {
  const dishes = [
    {
      id: 1,
      categoryId: 10,
      name: 'Paneer Tikka Masala',
      description: 'Char-grilled cottage cheese in tomato gravy',
      ingredientsSummary: 'Paneer, tomato, cream',
      dietaryType: 'veg',
    },
    {
      id: 2,
      categoryId: 10,
      name: 'Butter Chicken',
      description: 'Tandoori chicken simmered in makhani sauce',
      ingredientsSummary: 'Chicken, butter, spices',
      dietaryType: 'non_veg',
    },
    {
      id: 3,
      categoryId: 20,
      name: 'Dal Tadka',
      description: 'Yellow lentils tempered with cumin and garlic',
      ingredientsSummary: 'Toor dal, cumin, garlic',
      dietaryType: 'vegan',
    },
  ];

  // Veg includes both veg and vegan
  assert.deepEqual(
    filterQrMenuItems(dishes, { categoryId: 'all', dietary: 'veg', searchQuery: '' }).map((d) => d.id),
    [1, 3]
  );

  // Vegan only
  assert.deepEqual(
    filterQrMenuItems(dishes, { categoryId: 'all', dietary: 'vegan', searchQuery: '' }).map((d) => d.id),
    [3]
  );

  // Category + search text
  assert.deepEqual(
    filterQrMenuItems(dishes, { categoryId: 10, dietary: 'all', searchQuery: 'makhani' }).map((d) => d.id),
    [2]
  );
});
