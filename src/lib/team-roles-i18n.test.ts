import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_GROUPS,
  VALID_TEAM_ROLE_IDS,
} from './team-roles';
import {
  DEFAULT_ROLE_HELP_LANGUAGE,
  ROLE_HELP_LANGUAGE_OPTIONS,
  getPermissionCopy,
  getPermissionGroupLabel,
  getRoleHelpCopy,
  isValidRoleHelpLanguage,
  type RoleHelpLanguage,
} from './team-roles-i18n';

const ALL_LANGS: RoleHelpLanguage[] = ['en', 'bn', 'hi'];
const BENGALI_RANGE = /[\u0980-\u09FF]/;
// Exclude U+0964 (।) and U+0965 (॥) which are shared punctuation used in both Bengali and Hindi
const DEVANAGARI_RANGE = /[\u0900-\u0963\u0966-\u097F]/;

test('default role help language is English and options cover EN, BN, HI', () => {
  assert.equal(DEFAULT_ROLE_HELP_LANGUAGE, 'en');
  assert.deepEqual(
    ROLE_HELP_LANGUAGE_OPTIONS.map((o) => o.id),
    ['en', 'bn', 'hi']
  );
  assert.equal(isValidRoleHelpLanguage('en'), true);
  assert.equal(isValidRoleHelpLanguage('bn'), true);
  assert.equal(isValidRoleHelpLanguage('hi'), true);
  assert.equal(isValidRoleHelpLanguage('fr'), false);
});

test('all 18 permissions, 4 groups, and 6 roles have clean translations with no mixed scripts', () => {
  assert.equal(ALL_PERMISSION_KEYS.length, 18);
  for (const lang of ALL_LANGS) {
    for (const group of PERMISSION_GROUPS) {
      const label = getPermissionGroupLabel(group, lang);
      assert.ok(label.trim().length > 0, `Missing group label for ${group} (${lang})`);
      if (lang === 'en') {
        assert.equal(BENGALI_RANGE.test(label), false);
        assert.equal(DEVANAGARI_RANGE.test(label), false);
      } else if (lang === 'bn') {
        assert.equal(DEVANAGARI_RANGE.test(label), false, `Devanagari leaked into bn group: ${label}`);
      } else if (lang === 'hi') {
        assert.equal(BENGALI_RANGE.test(label), false, `Bengali leaked into hi group: ${label}`);
      }
    }

    for (const key of ALL_PERMISSION_KEYS) {
      const copy = getPermissionCopy(key, lang);
      assert.ok(copy.label.trim().length > 0, `Missing perm label for ${key} (${lang})`);
      assert.ok(copy.description.trim().length > 0, `Missing perm desc for ${key} (${lang})`);
      const combined = `${copy.label} ${copy.description}`;
      if (lang === 'en') {
        assert.equal(BENGALI_RANGE.test(combined), false, `Bengali leaked into en perm: ${key}`);
        assert.equal(DEVANAGARI_RANGE.test(combined), false, `Devanagari leaked into en perm: ${key}`);
      } else if (lang === 'bn') {
        assert.equal(DEVANAGARI_RANGE.test(combined), false, `Devanagari leaked into bn perm: ${key}`);
        assert.equal(BENGALI_RANGE.test(combined), true, `Expected Bengali script in bn perm: ${key}`);
      } else if (lang === 'hi') {
        assert.equal(BENGALI_RANGE.test(combined), false, `Bengali leaked into hi perm: ${key}`);
        assert.equal(DEVANAGARI_RANGE.test(combined), true, `Expected Devanagari script in hi perm: ${key}`);
      }
    }

    for (const roleId of VALID_TEAM_ROLE_IDS) {
      const roleCopy = getRoleHelpCopy(roleId, lang);
      assert.ok(roleCopy.label.trim().length > 0, `Missing role label for ${roleId} (${lang})`);
      assert.ok(roleCopy.accessSummary.trim().length > 0, `Missing role summary for ${roleId} (${lang})`);
      assert.ok(roleCopy.description.trim().length > 0, `Missing role desc for ${roleId} (${lang})`);
      const combined = `${roleCopy.label} ${roleCopy.accessSummary} ${roleCopy.description}`;
      if (lang === 'en') {
        assert.equal(BENGALI_RANGE.test(combined), false);
        assert.equal(DEVANAGARI_RANGE.test(combined), false);
      } else if (lang === 'bn') {
        assert.equal(DEVANAGARI_RANGE.test(combined), false, `Devanagari leaked into bn role: ${roleId}`);
        assert.equal(BENGALI_RANGE.test(combined), true, `Expected Bengali script in bn role: ${roleId}`);
      } else if (lang === 'hi') {
        assert.equal(BENGALI_RANGE.test(combined), false, `Bengali leaked into hi role: ${roleId}`);
        assert.equal(DEVANAGARI_RANGE.test(combined), true, `Expected Devanagari script in hi role: ${roleId}`);
      }
    }
  }
});
