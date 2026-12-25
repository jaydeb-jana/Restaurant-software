import type { PermissionDefinition, PermissionKey, TeamRoleId } from './team-roles';

export type RoleHelpLanguage = 'en' | 'bn' | 'hi';

export const DEFAULT_ROLE_HELP_LANGUAGE: RoleHelpLanguage = 'en';

export const ROLE_HELP_LANGUAGE_STORAGE_KEY = 'restocraft_role_help_lang';

export interface RoleHelpLanguageOption {
  id: RoleHelpLanguage;
  label: string;
  shortLabel: string;
}

export const ROLE_HELP_LANGUAGE_OPTIONS: RoleHelpLanguageOption[] = [
  { id: 'en', label: 'English', shortLabel: 'EN' },
  { id: 'bn', label: 'বাংলা', shortLabel: 'বাংলা' },
  { id: 'hi', label: 'हिन्दी', shortLabel: 'हिन्दी' },
];

export interface LocalizedTextPair {
  label: string;
  description: string;
}

export interface LocalizedRoleCopy {
  label: string;
  accessSummary: string;
  description: string;
}

export interface RoleHelpUiStrings {
  languageAriaLabel: string;
  guideTitle: string;
  rolesCount: (count: number) => string;
  permissionsHeading: string;
  customizePermissions: string;
  enabledSummary: (enabled: number, total: number) => string;
  customBadge: string;
  resetDefaults: string;
  defaultAccessHint: string;
  permissionsCount: (count: number) => string;
  roleSummaryLabel: string;
}

export const ROLE_HELP_UI: Record<RoleHelpLanguage, RoleHelpUiStrings> = {
  en: {
    languageAriaLabel: 'Choose explanation language',
    guideTitle: 'Role permissions guide',
    rolesCount: (n) => `${n} roles`,
    permissionsHeading: 'Permissions',
    customizePermissions: 'Customize permissions',
    enabledSummary: (e, t) => `${e} of ${t} turned ON`,
    customBadge: 'Custom',
    resetDefaults: 'Reset to default',
    defaultAccessHint: 'What this role can do:',
    permissionsCount: (n) => `${n} permissions`,
    roleSummaryLabel: 'What they can do',
  },
  bn: {
    languageAriaLabel: 'বোঝার ভাষা বেছে নিন',
    guideTitle: 'রোলের কাজ ও পারমিশন গাইড',
    rolesCount: (n) => `${n}টি রোল`,
    permissionsHeading: 'পারমিশন',
    customizePermissions: 'পারমিশন কাস্টমাইজ করুন',
    enabledSummary: (e, t) => `${t}টির মধ্যে ${e}টি চালু`,
    customBadge: 'কাস্টম',
    resetDefaults: 'আগের অবস্থায় ফেরান',
    defaultAccessHint: 'এই রোলটি কী কী করতে পারবে:',
    permissionsCount: (n) => `${n}টি পারমিশন`,
    roleSummaryLabel: 'কী কী করতে পারবে',
  },
  hi: {
    languageAriaLabel: 'समझने की भाषा चुनें',
    guideTitle: 'रोल और परमिशन गाइड',
    rolesCount: (n) => `${n} रोल`,
    permissionsHeading: 'परमिशन',
    customizePermissions: 'परमिशन बदलें',
    enabledSummary: (e, t) => `${t} में से ${e} चालू हैं`,
    customBadge: 'कस्टम',
    resetDefaults: 'डिफ़ॉल्ट करें',
    defaultAccessHint: 'यह रोल क्या-क्या कर सकता है:',
    permissionsCount: (n) => `${n} परमिशन`,
    roleSummaryLabel: 'क्या-क्या कर सकते हैं',
  },
};

export const PERMISSION_GROUP_LABELS: Record<
  RoleHelpLanguage,
  Record<PermissionDefinition['group'], string>
> = {
  en: {
    'Orders & Floor': 'Orders & Floor',
    'Kitchen & Menu': 'Kitchen & Menu',
    'Billing & Guests': 'Billing & Guests',
    Workspace: 'Settings & Reports',
  },
  bn: {
    'Orders & Floor': 'অর্ডার ও টেবিলের কাজ',
    'Kitchen & Menu': 'কিচেন ও মেনু',
    'Billing & Guests': 'বিল ও কাস্টমার',
    Workspace: 'সেটিংস ও রিপোর্ট',
  },
  hi: {
    'Orders & Floor': 'ऑर्डर और टेबल का काम',
    'Kitchen & Menu': 'किचन और मेनू',
    'Billing & Guests': 'बिल और ग्राहक',
    Workspace: 'सेटिंग्स और रिपोर्ट',
  },
};

export const PERMISSION_TRANSLATIONS: Record<
  RoleHelpLanguage,
  Record<PermissionKey, LocalizedTextPair>
> = {
  en: {
    'orders:place': {
      label: 'Place new orders',
      description: 'Take new orders for dine-in tables or takeaway guests.',
    },
    'orders:accept': {
      label: 'Accept incoming orders',
      description:
        'Approve new QR or online orders and send them to the kitchen. (Cannot reject or cancel orders.)',
    },
    'orders:cancel': {
      label: 'Reject / Cancel orders',
      description:
        'Reject incoming orders, cancel active orders, or block spam/fake pending orders.',
    },
    'waiter:serve': {
      label: 'Serve food to tables',
      description: 'Get alerts when food is ready and mark dishes as served.',
    },
    'tables:clean': {
      label: 'Clean tables',
      description: 'See tables that need cleaning and mark them ready for the next guest.',
    },
    'guest:calls': {
      label: 'Answer guest calls',
      description: 'Get alerts when seated guests call a waiter for help.',
    },
    'tables:view': {
      label: 'View floor & seat guests',
      description:
        'See table status, seat guests, and move orders between tables. (Cannot add, edit, or delete tables.)',
    },
    'tables:manage': {
      label: 'Edit tables & floor setup',
      description: 'Add, edit, or delete dining tables, seat counts, and floor areas.',
    },
    'kitchen:cook': {
      label: 'Kitchen screen (Cook food)',
      description: 'See approved orders on the kitchen screen, cook, and mark them ready.',
    },
    'menu:availability': {
      label: 'Turn dishes ON / OFF',
      description: 'Mark any dish as Available or Out of Stock on the menu.',
    },
    'menu:manage': {
      label: 'Edit menu & prices',
      description: 'Add, edit, or delete dishes, prices, photos, and categories.',
    },
    'payments:collect': {
      label: 'Collect payments & bills',
      description:
        'Take cash, UPI, card, or wallet payments and print bills. (Cannot give discounts, refund, or void bills.)',
    },
    'payments:refund': {
      label: 'Refunds, discounts & void bills',
      description: 'Give discounts on bills, issue refunds to customers, or void/delete bills.',
    },
    'crm:manage': {
      label: 'Customers & loyalty',
      description: 'See customer details, wallet balance, loyalty points, and complaints.',
    },
    'whatsapp:manage': {
      label: 'Integrations & payment gateways',
      description: 'Connect WhatsApp messaging and payment gateways like Razorpay or UPI.',
    },
    'team:manage': {
      label: 'Manage staff & roles',
      description: 'Add, edit, or remove staff members. Cannot change the Owner.',
    },
    'website:manage': {
      label: 'Website & photos',
      description: 'Update the restaurant website link, photos, gallery, and Google listing text.',
    },
    'analytics:view': {
      label: 'Dashboard & sales reports',
      description: 'See the Home dashboard with daily sales, order counts, and reports.',
    },
  },
  bn: {
    'orders:place': {
      label: 'নতুন অর্ডার তুলতে পারবে',
      description: 'টেবিলের কাস্টমার বা পার্সেল (টেকঅ্যাওয়ে) অর্ডার নতুন করে বসাতে পারবে।',
    },
    'orders:accept': {
      label: 'অর্ডার Accept ও কিচেনে পাঠানো',
      description:
        'নতুন আসা QR বা অনলাইন অর্ডার Accept করে রান্নার জন্য কিচেনে পাঠাতে পারবে। (অর্ডার বাতিল বা ব্লক করতে পারবে না)',
    },
    'orders:cancel': {
      label: 'অর্ডার বাতিল ও স্প্যাম ব্লক',
      description:
        'নতুন অর্ডার Reject করা, চলাকালীন অর্ডার Cancel করা বা ভুয়া/স্প্যাম অর্ডার ব্লক করতে পারবে।',
    },
    'waiter:serve': {
      label: 'টেবিলে খাবার পৌঁছে দেওয়া',
      description: 'খাবার রেডি হলে নোটিফিকেশন পাবে এবং টেবিলে দিয়ে Served মার্ক করতে পারবে।',
    },
    'tables:clean': {
      label: 'টেবিল পরিষ্কারের কাজ',
      description: 'কোন টেবিল নোংরা আছে তা দেখবে, পরিষ্কার করবে এবং নতুন কাস্টমারের জন্য Ready করবে।',
    },
    'guest:calls': {
      label: 'কাস্টমারের ডাক শোনা (Call Waiter)',
      description: 'টেবিল থেকে কাস্টমার সাহায্যের জন্য ডাকলে অ্যালার্ট পাবে ও সেখানে যেতে পারবে।',
    },
    'tables:view': {
      label: 'টেবিল দেখা ও কাস্টমার বসানো',
      description:
        'কোন টেবিল খালি বা ভরা আছে তা দেখবে, কাস্টমার বসাবে ও অর্ডার অন্য টেবিলে সরাবে। (টেবিল যোগ বা ডিলিট করতে পারবে না)',
    },
    'tables:manage': {
      label: 'টেবিল ও ফ্লোর সেটআপ বদলানো',
      description: 'নতুন টেবিল বা রুম/এরিয়া তৈরি করা, সিট সংখ্যা বদলানো ও টেবিল ডিলিট করতে পারবে।',
    },
    'kitchen:cook': {
      label: 'কিচেন স্ক্রিন ও রান্না (KDS)',
      description: 'কিচেনে আসা অর্ডার দেখবে, রান্না শুরু করবে এবং তৈরি হলে Ready মার্ক করবে।',
    },
    'menu:availability': {
      label: 'খাবার চালু / বন্ধ (স্টক)',
      description: 'মেনু থেকে কোনো খাবার শেষ হয়ে গেলে Out of Stock বা আবার Available করতে পারবে।',
    },
    'menu:manage': {
      label: 'মেনু, দাম ও ছবি বদলানো',
      description: 'নতুন খাবার বা ক্যাটাগরি যোগ, দাম পরিবর্তন, ছবি আপলোড ও খাবার ডিলিট করতে পারবে।',
    },
    'payments:collect': {
      label: 'টাকা নেওয়া ও বিল প্রিন্ট',
      description:
        'ক্যাশ, UPI, কার্ড বা ওয়ালেটে সাধারণ পেমেন্ট নিতে ও বিল প্রিন্ট করতে পারবে। (ডিসকাউন্ট, রিফান্ড বা বিল ডিলিট করতে পারবে না)',
    },
    'payments:refund': {
      label: 'ডিসকাউন্ট, রিফান্ড ও বিল বাতিল',
      description: 'বিলে ডিসকাউন্ট দেওয়া, টাকা ফেরত (Refund) করা বা বিল ভয়েড/ডিলিট করতে পারবে।',
    },
    'crm:manage': {
      label: 'কাস্টমার তালিকা ও লয়্যালটি',
      description: 'কাস্টমারের নাম-নম্বর, ওয়ালেট ব্যালেন্স, পয়েন্ট এবং অভিযোগ দেখতে পারবে।',
    },
    'whatsapp:manage': {
      label: 'ইন্টিগ্রেশন ও পেমেন্ট গেটওয়ে',
      description: 'হোয়াটসঅ্যাপ মেসেজ এবং অনলাইন পেমেন্ট গেটওয়ে সেটআপ ও পরিচালনা করতে পারবে।',
    },
    'team:manage': {
      label: 'স্টাফ যোগ ও রোল বদলানো',
      description: 'নতুন স্টাফ যোগ, পারমিশন বদলানো ও রিমুভ করতে পারবে। (মালিক বা Owner-কে বদলাতে পারবে না)',
    },
    'website:manage': {
      label: 'ওয়েবসাইট ও গ্যালারি',
      description: 'রেস্টুরেন্টের ওয়েবসাইটের লিংক, ছবি, গ্যালারি এবং গুগল তথ্য আপডেট করতে পারবে।',
    },
    'analytics:view': {
      label: 'হোম ড্যাশবোর্ড ও বিক্রির রিপোর্ট',
      description: 'প্রতিদিনের মোট বিক্রি, কতগুলো অর্ডার হয়েছে এবং ব্যবসার রিপোর্ট দেখতে পারবে।',
    },
  },
  hi: {
    'orders:place': {
      label: 'नया ऑर्डर लेना',
      description: 'टेबल पर बैठे ग्राहकों या पैकिंग (टेकअवे) के लिए नया ऑर्डर डाल सकता है।',
    },
    'orders:accept': {
      label: 'ऑर्डर Accept कर किचन में भेजना',
      description:
        'नए QR या ऑनलाइन ऑर्डर को Accept करके किचन में भेज सकता है। (ऑर्डर Reject या Cancel नहीं कर सकता)',
    },
    'orders:cancel': {
      label: 'ऑर्डर Reject / Cancel और स्पैम ब्लॉक',
      description:
        'नए ऑर्डर Reject करना, चालू ऑर्डर Cancel करना या नकली/स्पैम ऑर्डर ब्लॉक कर सकता है।',
    },
    'waiter:serve': {
      label: 'टेबल पर खाना परोसना',
      description: 'खाना तैयार होने का अलर्ट पाएगा और टेबल पर देकर Served मार्क करेगा।',
    },
    'tables:clean': {
      label: 'टेबल साफ़ करना',
      description: 'गंदी टेबल देखकर साफ़ करेगा और नए ग्राहक के लिए Ready मार्क करेगा।',
    },
    'guest:calls': {
      label: 'ग्राहक की कॉल का जवाब देना',
      description: 'टेबल से ग्राहक मदद के लिए वेटर बुलाएगा तो अलर्ट मिलेगा।',
    },
    'tables:view': {
      label: 'टेबल देखना और ग्राहक बैठाना',
      description:
        'खाली या भरी टेबल देखेगा, ग्राहक बैठाएगा और ऑर्डर दूसरी टेबल पर शिफ्ट करेगा। (टेबल जोड़ या डिलीट नहीं कर सकता)',
    },
    'tables:manage': {
      label: 'टेबल और फ़्लोर सेटअप बदलना',
      description: 'नई टेबल या एरिया जोड़ना, सीट संख्या बदलना और टेबल डिलीट करना।',
    },
    'kitchen:cook': {
      label: 'किचन स्क्रीन (खाना बनाना)',
      description: 'किचन में आए ऑर्डर देखेगा, बनाना शुरू करेगा और तैयार होने पर Ready करेगा।',
    },
    'menu:availability': {
      label: 'डिश चालू / बंद (स्टॉक)',
      description: 'मेनू में किसी भी डिश को Available या Out of Stock कर सकता है।',
    },
    'menu:manage': {
      label: 'मेनू और कीमत बदलना',
      description: 'नए खाने, कीमत, फोटो और कैटेगरी जोड़ना, बदलना या हटाना।',
    },
    'payments:collect': {
      label: 'पेमेंट लेना और बिल देना',
      description:
        'कैश, UPI, कार्ड या वॉलेट से सामान्य पेमेंट लेकर बिल दे सकता है। (डिस्काउंट, रिफंड या बिल डिलीट नहीं कर सकता)',
    },
    'payments:refund': {
      label: 'डिस्काउंट, रिफंड और बिल रद्द करना',
      description: 'बिल पर डिस्काउंट देना, पैसे वापस (Refund) करना या बिल डिलीट/वॉइड करना।',
    },
    'crm:manage': {
      label: 'ग्राहक जानकारी और लॉयल्टी',
      description: 'ग्राहक प्रोफाइल, वॉलेट बैलेंस, लॉयल्टी पॉइंट और शिकायतें देख सकता है।',
    },
    'whatsapp:manage': {
      label: 'इंटीग्रेशन और पेमेंट गेटवे',
      description: 'मैसेजिंग और ऑनलाइन पेमेंट गेटवे जोड़ व प्रबंधित कर सकता है।',
    },
    'team:manage': {
      label: 'स्टाफ और रोल संभालना',
      description: 'स्टाफ जोड़ना, बदलना और हटाना (Owner को नहीं बदल सकता)।',
    },
    'website:manage': {
      label: 'वेबसाइट और फोटो',
      description: 'रेस्टोरेंट की वेबसाइट लिंक, फोटो, गैलरी और SEO अपडेट कर सकता है।',
    },
    'analytics:view': {
      label: 'डैशबोर्ड और बिक्री रिपोर्ट',
      description: 'होम डैशबोर्ड पर रोज़ की बिक्री, ऑर्डर और रिपोर्ट देख सकता है।',
    },
  },
};

export const ROLE_TRANSLATIONS: Record<RoleHelpLanguage, Record<TeamRoleId, LocalizedRoleCopy>> = {
  en: {
    owner: {
      label: 'Owner',
      accessSummary: 'Full control of everything',
      description:
        'Has access to everything — business details, billing plan, website, staff, menu, orders, kitchen, payments, and reports.',
    },
    manager: {
      label: 'Manager',
      accessSummary: 'Runs daily restaurant work',
      description:
        'Can run everything except changing business details, billing plan, or the Owner. Manages staff, menus, orders, kitchen, tables, and payments.',
    },
    cashier: {
      label: 'Cashier',
      accessSummary: 'Orders · Billing · Payments',
      description:
        'Takes and accepts orders, creates bills on POS, collects payments, and manages tables and customer details.',
    },
    chef: {
      label: 'Chef',
      accessSummary: 'Kitchen cooking · Dish stock',
      description:
        'Sees approved orders on the kitchen screen, cooks dishes, marks orders ready, and turns dishes ON/OFF if out of stock.',
    },
    waiter: {
      label: 'Waiter',
      accessSummary: 'Orders · Serving · Payments',
      description:
        'Takes new orders, gets alerts when food is ready, serves food to tables, and collects payments.',
    },
    staff: {
      label: 'Staff',
      accessSummary: 'Table cleaning · Guest help',
      description:
        'Keeps dining tables clean and ready, and responds when seated guests call for assistance.',
    },
  },
  bn: {
    owner: {
      label: 'Owner (মালিক)',
      accessSummary: 'সব কিছুর পূর্ণ নিয়ন্ত্রণ',
      description:
        'রেস্টুরেন্টের সবকিছু করতে পারবে — ব্যবসার তথ্য, বিলিং প্ল্যান, ওয়েবসাইট, স্টাফ, মেনু, অর্ডার, কিচেন, পেমেন্ট ও রিপোর্ট।',
    },
    manager: {
      label: 'Manager (ম্যানেজার)',
      accessSummary: 'দৈনন্দিন সব কাজ পরিচালনা',
      description:
        'ব্যবসার মূল তথ্য, প্ল্যান ও Owner ছাড়া বাকি সব কাজ করতে পারবে। স্টাফ, মেনু, অর্ডার, কিচেন, টেবিল ও পেমেন্ট সব চালাতে পারবে।',
    },
    cashier: {
      label: 'Cashier (ক্যাশিয়ার)',
      accessSummary: 'অর্ডার · বিল · পেমেন্ট',
      description:
        'নতুন অর্ডার নেওয়া ও Accept করা, POS থেকে বিল তৈরি করা, টাকা গ্রহণ করা এবং টেবিল ও কাস্টমার তথ্য সামলাতে পারবে।',
    },
    chef: {
      label: 'Chef (শেফ / বাবুর্চি)',
      accessSummary: 'কিচেনে রান্না · খাবারের স্টক',
      description:
        'কিচেন স্ক্রিনে অর্ডার দেখে রান্না করবে, খাবার রেডি হলে জানাবে এবং কোনো খাবার শেষ হলে মেনু থেকে বন্ধ/চালু করতে পারবে।',
    },
    waiter: {
      label: 'Waiter (ওয়েটার)',
      accessSummary: 'অর্ডার · পরিবেশন · পেমেন্ট',
      description:
        'নতুন অর্ডার তুলবে, খাবার রেডি হলে অ্যালার্ট পেয়ে টেবিলে পরিবেশন করবে এবং প্রয়োজনে বিল নিতে পারবে।',
    },
    staff: {
      label: 'Staff (স্টাফ / হেল্পার)',
      accessSummary: 'টেবিল পরিষ্কার · কাস্টমার সাহায্য',
      description:
        'টেবিল পরিষ্কার করে নতুন কাস্টমারের জন্য প্রস্তুত রাখবে এবং টেবিল থেকে কাস্টমার ডাকলে সাহায্যের জন্য যাবে।',
    },
  },
  hi: {
    owner: {
      label: 'Owner (मालिक)',
      accessSummary: 'हर चीज़ पर पूरा नियंत्रण',
      description:
        'सब कुछ कर सकता है — बिज़नेस जानकारी, बिलिंग प्लान, वेबसाइट, स्टाफ, मेनू, ऑर्डर, किचन, पेमेंट और रिपोर्ट।',
    },
    manager: {
      label: 'Manager (मैनेजर)',
      accessSummary: 'रोज़ का पूरा काम संभालता है',
      description:
        'बिज़नेस जानकारी, प्लान और Owner को छोड़कर बाकी सब कुछ चला सकता है। स्टाफ, मेनू, ऑर्डर, किचन, टेबल और पेमेंट संभालता है।',
    },
    cashier: {
      label: 'Cashier (कैशियर)',
      accessSummary: 'ऑर्डर · बिल · पेमेंट',
      description:
        'नया ऑर्डर लेता व Accept करता है, POS से बिल बनाता है, पेमेंट लेता है और टेबल व ग्राहक जानकारी देखता है।',
    },
    chef: {
      label: 'Chef (शेफ़ / रसोइया)',
      accessSummary: 'किचन में खाना · डिश स्टॉक',
      description:
        'किचन स्क्रीन पर ऑर्डर देखकर खाना बनाता है, तैयार होने पर Ready करता है और ज़रूरत पर डिश को Available/Out of Stock करता है।',
    },
    waiter: {
      label: 'Waiter (वेटर)',
      accessSummary: 'ऑर्डर · परोसना · पेमेंट',
      description:
        'नया ऑर्डर लेता है, खाना तैयार होने का अलर्ट पाकर टेबल पर परोसता है और पेमेंट भी ले सकता है।',
    },
    staff: {
      label: 'Staff (स्टाफ / हेल्पर)',
      accessSummary: 'टेबल सफ़ाई · ग्राहक मदद',
      description:
        'टेबल साफ़ करके नए ग्राहकों के लिए तैयार रखता है और ग्राहक के बुलाने पर मदद करने जाता है।',
    },
  },
};

export function isValidRoleHelpLanguage(value: unknown): value is RoleHelpLanguage {
  return value === 'en' || value === 'bn' || value === 'hi';
}

export function loadRoleHelpLanguage(): RoleHelpLanguage {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_ROLE_HELP_LANGUAGE;
    }
    const stored = window.localStorage.getItem(ROLE_HELP_LANGUAGE_STORAGE_KEY);
    if (isValidRoleHelpLanguage(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage errors (private mode / restricted iframe)
  }
  return DEFAULT_ROLE_HELP_LANGUAGE;
}

export function saveRoleHelpLanguage(lang: RoleHelpLanguage): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ROLE_HELP_LANGUAGE_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getRoleHelpCopy(roleId: TeamRoleId, lang: RoleHelpLanguage): LocalizedRoleCopy {
  return ROLE_TRANSLATIONS[lang]?.[roleId] ?? ROLE_TRANSLATIONS.en[roleId];
}

export function getPermissionCopy(
  permKey: PermissionKey,
  lang: RoleHelpLanguage
): LocalizedTextPair {
  return PERMISSION_TRANSLATIONS[lang]?.[permKey] ?? PERMISSION_TRANSLATIONS.en[permKey];
}

export function getPermissionGroupLabel(
  group: PermissionDefinition['group'],
  lang: RoleHelpLanguage
): string {
  return PERMISSION_GROUP_LABELS[lang]?.[group] ?? PERMISSION_GROUP_LABELS.en[group];
}
