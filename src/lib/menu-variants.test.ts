import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addonsToDrafts,
  buildAddonsPayloadFromDrafts,
  buildVariantsPayloadFromDrafts,
  createAddonDraft,
  createStarterAddonDrafts,
  createStarterVariantDrafts,
  createVariantDraft,
  formatAddonPriceLabel,
  formatAddonSummary,
  formatDishDisplayPrice,
  formatVariantPriceSummary,
  isAddonFree,
  resolveBasePriceFromDrafts,
  resolveDishCardPricing,
  resolveEffectiveVariantPrice,
  resolveOfferPricing,
  resolveVariantSellingPricing,
  variantsToPriceDrafts,
} from './menu-variants';

test('variantsToPriceDrafts maps positive, zero, and negative deltas to exact selling prices and preserves offerPrice', () => {
  const drafts = variantsToPriceDrafts(325, [
    { name: 'Half Plate', priceDelta: -125 },
    { name: 'Full Plate', priceDelta: 0, offerPrice: 279 },
    { name: '1 Kg Biryani', priceDelta: 125, offerPrice: 399 },
    { name: '2 Kg Biryani', priceDelta: 525 },
  ]);

  assert.equal(drafts.length, 4);
  assert.deepEqual(
    drafts.map((d) => ({ name: d.name, price: d.price, offerPrice: d.offerPrice })),
    [
      { name: 'Half Plate', price: '200', offerPrice: '' },
      { name: 'Full Plate', price: '325', offerPrice: '279' },
      { name: '1 Kg Biryani', price: '450', offerPrice: '399' },
      { name: '2 Kg Biryani', price: '850', offerPrice: '' },
    ]
  );
});

test('buildVariantsPayloadFromDrafts derives canonical basePrice from lowest option even when Base Price input is disabled/empty', () => {
  const result = buildVariantsPayloadFromDrafts(true, 0, [
    createVariantDraft('১ কেজি বিরিয়ানি', '450'),
    createVariantDraft('২ কেজি বিরিয়ানি', '850'),
    createVariantDraft('Half Plate', '200'),
    createVariantDraft('', ''), // trailing empty row ignored cleanly
  ]);

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.basePriceInr, 200);
    assert.equal(result.offerPriceInr, null);
    assert.deepEqual(result.variantsJson, [
      { name: '১ কেজি বিরিয়ানি', priceDelta: 250 },
      { name: '২ কেজি বিরিয়ানি', priceDelta: 650 },
      { name: 'Half Plate', priceDelta: 0 },
    ]);
  }
});

test('buildVariantsPayloadFromDrafts handles single-price Special Offer validation and output', () => {
  const validOffer = buildVariantsPayloadFromDrafts(false, 325, [], true, '249');
  assert.deepEqual(validOffer, {
    ok: true,
    basePriceInr: 325,
    offerPriceInr: 249,
    variantsJson: [],
  });

  const equalPrice = buildVariantsPayloadFromDrafts(false, 325, [], true, '325');
  assert.equal(equalPrice.ok, false);

  const higherPrice = buildVariantsPayloadFromDrafts(false, 325, [], true, '400');
  assert.equal(higherPrice.ok, false);

  const emptyOffer = buildVariantsPayloadFromDrafts(false, 325, [], true, '');
  assert.equal(emptyOffer.ok, false);

  const disabledOffer = buildVariantsPayloadFromDrafts(false, 325, [], false, '249');
  assert.deepEqual(disabledOffer, {
    ok: true,
    basePriceInr: 325,
    offerPriceInr: null,
    variantsJson: [],
  });
});

test('buildVariantsPayloadFromDrafts handles multi-price Special Offer validation and per-portion offer prices', () => {
  const valid = buildVariantsPayloadFromDrafts(
    true,
    0,
    [
      createVariantDraft('1 Kg Biryani', '450', '399'),
      createVariantDraft('2 Kg Biryani', '850', '749'),
    ],
    true
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.basePriceInr, 450);
    assert.equal(valid.offerPriceInr, 399);
    assert.deepEqual(valid.variantsJson, [
      { name: '1 Kg Biryani', priceDelta: 0, offerPrice: 399 },
      { name: '2 Kg Biryani', priceDelta: 400, offerPrice: 749 },
    ]);
  }

  // Rejects offer price >= portion price
  const badOffer = buildVariantsPayloadFromDrafts(
    true,
    0,
    [createVariantDraft('1 Kg Biryani', '450', '460')],
    true
  );
  assert.equal(badOffer.ok, false);

  // Rejects enabled Special Offer with zero portion offers entered
  const noneEntered = buildVariantsPayloadFromDrafts(
    true,
    0,
    [createVariantDraft('1 Kg Biryani', '450', '')],
    true
  );
  assert.equal(noneEntered.ok, false);
});

test('buildVariantsPayloadFromDrafts rejects missing label, non-positive price, or duplicates', () => {
  const missingLabel = buildVariantsPayloadFromDrafts(true, 325, [
    createVariantDraft('', '450'),
  ]);
  assert.equal(missingLabel.ok, false);

  const invalidPrice = buildVariantsPayloadFromDrafts(true, 325, [
    createVariantDraft('1 Kg Biryani', '0'),
  ]);
  assert.equal(invalidPrice.ok, false);

  const duplicate = buildVariantsPayloadFromDrafts(true, 325, [
    createVariantDraft('1 Kg Biryani', '450'),
    createVariantDraft('1 kg biryani', '500'),
  ]);
  assert.equal(duplicate.ok, false);

  const allBlank = buildVariantsPayloadFromDrafts(true, 325, [
    createVariantDraft('', ''),
  ]);
  assert.equal(allBlank.ok, false);
});

test('buildAddonsPayloadFromDrafts supports ₹0 / empty as Free alongside paid add-ons', () => {
  const result = buildAddonsPayloadFromDrafts(true, [
    createAddonDraft('Extra Mozzarella', '45'),
    createAddonDraft('Extra Spicy', '0'),
    createAddonDraft('No Onion / Garlic', ''),
    createAddonDraft('', ''), // trailing blank row ignored cleanly
  ]);

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.addonsJson, [
      { name: 'Extra Mozzarella', price: 45 },
      { name: 'Extra Spicy', price: 0 },
      { name: 'No Onion / Garlic', price: 0 },
    ]);
  }

  assert.equal(isAddonFree(0), true);
  assert.equal(isAddonFree('0'), true);
  assert.equal(isAddonFree(''), true);
  assert.equal(isAddonFree(45), false);
  assert.equal(formatAddonPriceLabel(0), 'Free');
  assert.equal(formatAddonPriceLabel(45), '+₹45');

  const summary = formatAddonSummary([
    { name: 'Extra Mozzarella', price: 45 },
    { name: 'Extra Spicy', price: 0 },
  ]);
  assert.equal(summary, 'Extra Mozzarella +₹45 · Extra Spicy Free');
});

test('buildAddonsPayloadFromDrafts validates negative prices, duplicate names, and blank state', () => {
  assert.deepEqual(
    buildAddonsPayloadFromDrafts(false, [createAddonDraft('Extra Cheese', '40')]),
    { ok: true, addonsJson: [] }
  );
  assert.equal(
    buildAddonsPayloadFromDrafts(true, [createAddonDraft('Extra Cheese', '-10')]).ok,
    false
  );
  assert.equal(
    buildAddonsPayloadFromDrafts(true, [
      createAddonDraft('Extra Spicy', '0'),
      createAddonDraft('extra spicy', '10'),
    ]).ok,
    false
  );
  assert.equal(
    buildAddonsPayloadFromDrafts(true, [createAddonDraft('', '30')]).ok,
    false
  );
  assert.equal(
    buildAddonsPayloadFromDrafts(true, [createAddonDraft('', '')]).ok,
    false
  );

  const drafts = addonsToDrafts([
    { name: 'Extra Mozzarella', price: 45 },
    { name: 'Extra Spicy', price: 0 },
  ]);
  assert.deepEqual(
    drafts.map((d) => ({ name: d.name, price: d.price })),
    [
      { name: 'Extra Mozzarella', price: '45' },
      { name: 'Extra Spicy', price: '0' },
    ]
  );
});

test('resolveOfferPricing and resolveDishCardPricing compute strikethrough original price and discount percent', () => {
  const pair = resolveOfferPricing(325, 249);
  assert.equal(pair.hasOffer, true);
  assert.equal(pair.originalPriceInr, 325);
  assert.equal(pair.sellingPriceInr, 249);
  assert.equal(pair.discountPercent, 23);

  const noOffer = resolveOfferPricing(325, null);
  assert.equal(noOffer.hasOffer, false);
  assert.equal(noOffer.sellingPriceInr, 325);

  const cardSingle = resolveDishCardPricing(325, [], 249);
  assert.equal(cardSingle.hasOffer, true);
  assert.equal(cardSingle.originalDisplay, '₹325');
  assert.equal(cardSingle.sellingDisplay, '₹249');
  assert.equal(cardSingle.maxDiscountPercent, 23);

  const cardMulti = resolveDishCardPricing(450, [
    { name: '1 Kg', priceDelta: 0, offerPrice: 399 },
    { name: '2 Kg', priceDelta: 400, offerPrice: 749 },
  ]);
  assert.equal(cardMulti.hasOffer, true);
  assert.equal(cardMulti.originalDisplay, '₹450 – ₹850');
  assert.equal(cardMulti.sellingDisplay, '₹399 – ₹749');
  assert.equal(
    resolveVariantSellingPricing(450, { priceDelta: 400, offerPrice: 749 }).sellingPriceInr,
    749
  );
});

test('resolveBasePriceFromDrafts returns lowest positive draft price or null', () => {
  assert.equal(
    resolveBasePriceFromDrafts([
      createVariantDraft('1 Kg', '450'),
      createVariantDraft('2 Kg', '850'),
    ]),
    450
  );
  assert.equal(
    resolveBasePriceFromDrafts([createVariantDraft('', ''), createVariantDraft('', '')]),
    null
  );
});

test('resolveEffectiveVariantPrice clamps invalid extreme negative delta to at least 1', () => {
  assert.equal(resolveEffectiveVariantPrice(300, { priceDelta: -500 }), 1);
  assert.equal(resolveEffectiveVariantPrice(325, { priceDelta: 125 }), 450);
  assert.equal(resolveEffectiveVariantPrice(325, null), 325);
});

test('formatVariantPriceSummary and formatDishDisplayPrice format multi-price dishes cleanly', () => {
  const variants = [
    { name: '500g', priceDelta: -75 },
    { name: '1 Kg', priceDelta: 125 },
    { name: '2 Kg', priceDelta: 525 },
    { name: '3 Kg', priceDelta: 925 },
  ];

  const summary = formatVariantPriceSummary(325, variants, 3);
  assert.match(summary, /500g/);
  assert.match(summary, /250/);
  assert.match(summary, /1 Kg/);
  assert.match(summary, /450/);
  assert.match(summary, /\+1 more/);

  const range = formatDishDisplayPrice(325, variants);
  assert.match(range, /250/);
  assert.match(range, /1,250/);
  assert.match(range, /–/);

  const single = formatDishDisplayPrice(325, []);
  assert.match(single, /325/);
});

test('starter rows create clean empty drafts ready for user input', () => {
  const starters = createStarterVariantDrafts();
  assert.equal(starters.length, 2);
  assert.equal(starters[0].name, '');
  assert.equal(starters[0].price, '');

  const addonStarters = createStarterAddonDrafts();
  assert.equal(addonStarters.length, 2);
  assert.equal(addonStarters[0].name, '');
  assert.equal(addonStarters[0].price, '');
});
