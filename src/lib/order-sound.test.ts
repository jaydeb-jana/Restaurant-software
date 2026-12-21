import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKdsOrderVoiceAnnouncement,
  buildLoudCombinedSoundboxWav,
  buildOrderVoiceAnnouncement,
  buildWaiterCleaningVoiceAnnouncement,
  buildWaiterPickupVoiceAnnouncement,
  claimKdsOrderAnnouncement,
  claimOrderAnnouncement,
  claimWaiterReadyAnnouncement,
  clearWaiterReadyOrderSeen,
  formatSpokenCustomerName,
  formatSpokenRupees,
  formatSpokenTable,
  markKdsOrdersAlreadySeen,
  markOrdersAlreadySeen,
  markWaiterReadyOrdersSeen,
  normalizePcmSamplesToMaxLoudness,
  resetKdsOrderAnnouncementTracking,
  resetOrderAnnouncementTracking,
  resetWaiterReadyAnnouncementTracking,
  selectSoundboxVoice,
} from './order-sound';

test('formatSpokenRupees formats whole rupees and paise like a PhonePe Soundbox', () => {
  assert.equal(formatSpokenRupees(450), 'Rupees 450');
  assert.equal(formatSpokenRupees(1250.0), 'Rupees 1250');
  assert.equal(formatSpokenRupees(93.5), 'Rupees 93 and 50 paise');
  assert.equal(formatSpokenRupees(242.25), 'Rupees 242 and 25 paise');
});

test('formatSpokenTable formats table numbers cleanly without duplicating Table prefix', () => {
  assert.equal(formatSpokenTable('6'), 'Table 6');
  assert.equal(formatSpokenTable('Table 6'), 'Table 6');
  assert.equal(formatSpokenTable('T1'), 'Table T 1');
  assert.equal(formatSpokenTable('Table T2'), 'Table T 2');
  assert.equal(formatSpokenTable(''), '');
});

test('formatSpokenCustomerName cleans real user names and omits generic walk-in placeholders', () => {
  assert.equal(formatSpokenCustomerName('Jaydeb Jana'), 'Jaydeb Jana');
  assert.equal(formatSpokenCustomerName('  Ananya   Sen 😊 '), 'Ananya Sen');
  assert.equal(formatSpokenCustomerName('Walk-in Guest'), '');
  assert.equal(formatSpokenCustomerName('Guest'), '');
  assert.equal(formatSpokenCustomerName(''), '');
});

test('buildOrderVoiceAnnouncement builds crisp English Soundbox announcements with customer name', () => {
  assert.equal(
    buildOrderVoiceAnnouncement({
      amountInr: 242,
      tableNumber: 'T1',
      orderType: 'qr_table',
      customerName: 'Jaydeb Jana',
    }),
    'New order received from Jaydeb Jana. Table T 1, Rupees 242.'
  );
  assert.equal(
    buildOrderVoiceAnnouncement({
      amountInr: 650,
      orderType: 'delivery',
      customerName: 'Ananya Sen',
    }),
    'New delivery order received from Ananya Sen. Rupees 650.'
  );
  assert.equal(
    buildOrderVoiceAnnouncement({
      amountInr: 320.5,
      orderType: 'takeaway',
      customerName: 'Walk-in Guest',
    }),
    'New takeaway order received. Rupees 320 and 50 paise.'
  );
  assert.equal(
    buildOrderVoiceAnnouncement({
      amountInr: 450,
      tableNumber: '6',
      customerName: 'Rahul Sharma',
      orderCount: 3,
    }),
    '3 new orders received from Rahul Sharma. Table 6, Rupees 450.'
  );
  assert.equal(buildOrderVoiceAnnouncement(), 'New order received.');
});

test('selectSoundboxVoice prioritizes Indian-English female voices over other locales', () => {
  const voices = [
    { name: 'Google US English', lang: 'en-US' },
    { name: 'Rishi', lang: 'en-IN' },
    { name: 'Microsoft Neerja Online (Natural) - English (India)', lang: 'en-IN' },
    { name: 'Google UK English Female', lang: 'en-GB' },
    { name: 'Hindi Voice', lang: 'hi-IN' },
  ];

  const picked = selectSoundboxVoice(voices);
  assert.equal(picked?.name, 'Microsoft Neerja Online (Natural) - English (India)');

  const fallback = selectSoundboxVoice([
    { name: 'Hindi Voice', lang: 'hi-IN' },
    { name: 'Google UK English Female', lang: 'en-GB' },
    { name: 'Microsoft David', lang: 'en-US' },
  ]);
  assert.equal(fallback?.name, 'Google UK English Female');

  assert.equal(selectSoundboxVoice([{ name: 'Hindi Only', lang: 'hi-IN' }]), null);
});

test('claimOrderAnnouncement prevents duplicate alerts between Socket.IO and polling', () => {
  resetOrderAnnouncementTracking();
  markOrdersAlreadySeen([101, 102]);
  assert.equal(claimOrderAnnouncement(101), false);
  assert.equal(claimOrderAnnouncement(102), false);
  assert.equal(claimOrderAnnouncement(103), true);
  assert.equal(claimOrderAnnouncement(103), false);
  resetOrderAnnouncementTracking();
});

test('normalizePcmSamplesToMaxLoudness maximizes quiet speech cleanly without clipping', () => {
  const quiet = new Float32Array([0.05, -0.1, 0.25, -0.2, 0.0]);
  const appliedGain = normalizePcmSamplesToMaxLoudness(quiet, 0.98, 4.0);
  assert.ok(appliedGain > 3.5);
  let maxOut = 0;
  for (const s of quiet) {
    assert.ok(Math.abs(s) <= 0.9801, 'sample must not clip beyond targetPeak');
    if (Math.abs(s) > maxOut) maxOut = Math.abs(s);
  }
  assert.ok(maxOut > 0.95, 'peak output should reach near full digital loudness');
});

test('buildLoudCombinedSoundboxWav prepends 440ms PhonePe chime cleanly to a 24kHz PCM WAV', () => {
  const sampleRate = 24000;
  const numSamples = 1200;
  const input = new ArrayBuffer(44 + numSamples * 2);
  const v = new DataView(input);
  v.setUint32(0, 0x52494646, false);
  v.setUint32(4, 36 + numSamples * 2, true);
  v.setUint32(8, 0x57415645, false);
  v.setUint32(12, 0x666d7420, false);
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  v.setUint32(36, 0x64617461, false);
  v.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i += 1) {
    v.setInt16(44 + i * 2, Math.round(Math.sin(i * 0.1) * 3000), true);
  }

  const merged = buildLoudCombinedSoundboxWav(input, true);
  const mv = new DataView(merged);
  assert.equal(mv.getUint32(0, false), 0x52494646); // RIFF
  assert.equal(mv.getUint32(8, false), 0x57415645); // WAVE
  assert.ok(merged.byteLength > input.byteLength + 18000, 'merged WAV includes chime samples');
});

test('buildKdsOrderVoiceAnnouncement announces newly accepted order table, dishes, portions, and quantities', () => {
  assert.equal(
    buildKdsOrderVoiceAnnouncement({
      orderId: 501,
      tableNumber: 'T1',
      orderType: 'qr_table',
      items: [
        { itemName: 'Old Delhi Butter Chicken', variantName: 'Half', quantity: 2 },
        { itemName: 'Butter Garlic Naan', quantity: 1 },
        { itemName: 'Cancelled Soup', quantity: 3, kitchenStatus: 'cancelled' },
      ],
    }),
    'New order received for Table T 1. 2 Old Delhi Butter Chicken Half, 1 Butter Garlic Naan.'
  );

  assert.equal(
    buildKdsOrderVoiceAnnouncement({
      orderId: 502,
      orderType: 'delivery',
      items: [{ itemName: 'Smoky Paneer Tikka', variantName: 'Regular', quantity: 1 }],
    }),
    'New delivery order received. 1 Smoky Paneer Tikka Regular.'
  );

  assert.equal(
    buildKdsOrderVoiceAnnouncement([
      {
        orderId: 601,
        tableNumber: 'T1',
        items: [{ itemName: 'Butter Garlic Naan', quantity: 2 }],
      },
      {
        orderId: 602,
        tableNumber: 'T2',
        items: [
          { itemName: 'Butter Garlic Naan', quantity: 3 },
          { itemName: 'Dal Makhani', quantity: 1 },
        ],
      },
    ]),
    '2 new kitchen orders received. 5 Butter Garlic Naan, 1 Dal Makhani.'
  );

  assert.equal(
    buildKdsOrderVoiceAnnouncement({
      tableNumber: '4',
      items: [
        { itemName: 'Dish A', quantity: 1 },
        { itemName: 'Dish B', quantity: 1 },
        { itemName: 'Dish C', quantity: 1 },
        { itemName: 'Dish D', quantity: 1 },
        { itemName: 'Dish E', quantity: 1 },
        { itemName: 'Dish F', quantity: 1 },
        { itemName: 'Dish G', quantity: 1 },
      ],
    }),
    'New order received for Table 4. 1 Dish A, 1 Dish B, 1 Dish C, 1 Dish D, 1 Dish E, and 2 more dishes.'
  );
});

test('claimKdsOrderAnnouncement tracks KDS cooking announcements independently from Live Orders', () => {
  resetOrderAnnouncementTracking();
  resetKdsOrderAnnouncementTracking();

  // Already announced on Live Orders at intake ('new'), must still announce on KDS when accepted
  assert.equal(claimOrderAnnouncement(701), true);
  assert.equal(claimKdsOrderAnnouncement(701), true);
  assert.equal(claimKdsOrderAnnouncement(701), false);

  markKdsOrdersAlreadySeen([702, 703]);
  assert.equal(claimKdsOrderAnnouncement(702), false);
  assert.equal(claimKdsOrderAnnouncement(703), false);
  assert.equal(claimKdsOrderAnnouncement(704), true);

  resetOrderAnnouncementTracking();
  resetKdsOrderAnnouncementTracking();
});

test('buildWaiterPickupVoiceAnnouncement and buildWaiterCleaningVoiceAnnouncement build clear alerts', () => {
  assert.equal(
    buildWaiterPickupVoiceAnnouncement({
      orderId: 801,
      tableNumber: 'T2',
      orderType: 'qr_table',
      items: [
        { itemName: 'Butter Chicken', variantName: 'Half', quantity: 2 },
        { itemName: 'Garlic Naan', quantity: 3 },
      ],
    }),
    'Order ready for pickup at Table T 2. 2 Butter Chicken Half, 3 Garlic Naan.'
  );

  assert.equal(
    buildWaiterPickupVoiceAnnouncement({
      orderId: 802,
      orderType: 'takeaway',
      items: [{ itemName: 'Veg Biryani', quantity: 1 }],
    }),
    'Takeaway order ready for pickup. 1 Veg Biryani.'
  );

  assert.equal(buildWaiterCleaningVoiceAnnouncement('T5'), 'Cleaning requested for Table T 5.');
  assert.equal(buildWaiterCleaningVoiceAnnouncement(null), 'New table cleaning request.');
});

test('claimWaiterReadyAnnouncement supports re-announcing if an order is stepped back and made ready again', () => {
  resetWaiterReadyAnnouncementTracking();
  markWaiterReadyOrdersSeen([901]);
  assert.equal(claimWaiterReadyAnnouncement(901), false);
  assert.equal(claimWaiterReadyAnnouncement(902), true);
  assert.equal(claimWaiterReadyAnnouncement(902), false);

  clearWaiterReadyOrderSeen(902);
  assert.equal(claimWaiterReadyAnnouncement(902), true);
  resetWaiterReadyAnnouncementTracking();
});

