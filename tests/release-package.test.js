const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const languages = ['tr', 'en', 'de', 'pt-BR', 'es', 'fr'];
const localeFiles = languages.map(language => `locales/${language}.json`);
const chromeLocaleFiles = languages.map(language => `_locales/${language.replace('-', '_')}/messages.json`);

function flatten(value, prefix = '', output = {}) {
    for (const [key, item] of Object.entries(value)) {
        const full = prefix ? `${prefix}.${key}` : key;
        if (item && typeof item === 'object' && !Array.isArray(item)) {
            flatten(item, full, output);
        } else {
            output[full] = item;
        }
    }
    return output;
}

test('package and manifest versions stay aligned', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

    assert.equal(packageJson.version, manifest.version);
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
});

test('Chrome Web Store descriptions resolve in all supported locales', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    assert.equal(manifest.default_locale, 'en');
    const [, messageKey] = manifest.description.match(/^__MSG_(\w+)__$/);

    for (const localeFile of chromeLocaleFiles) {
        const messages = JSON.parse(fs.readFileSync(path.join(root, localeFile), 'utf8'));
        const description = messages[messageKey]?.message;
        assert.ok(description?.trim(), `Missing description in ${localeFile}`);
        assert.ok(description.length <= 132, `Description exceeds 132 characters in ${localeFile}`);
    }
});

test('extension name is localized within the store limit and the old name is gone', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    assert.equal(manifest.name, '__MSG_extensionName__');
    for (const localeFile of chromeLocaleFiles) {
        const name = JSON.parse(fs.readFileSync(path.join(root, localeFile), 'utf8')).extensionName?.message;
        assert.match(name, /^Unfollow Radar\u00a0?: .*Instagram/, localeFile);
        assert.ok(name.length <= 75, `Name exceeds 75 characters in ${localeFile}`);
    }
    for (const entry of ['manifest.json', 'src', '_locales', 'locales', 'README.md', 'docs']) {
        const full = path.join(root, entry);
        const files = fs.statSync(full).isDirectory()
            ? fs.readdirSync(full, { recursive: true }).map(file => path.join(full, file))
            : [full];
        for (const file of files.filter(item => /\.(js|json|html|css|md)$/.test(item))) {
            assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Instagram\s+Unfollow\s+Radar/i, file);
        }
    }
});

test('documented permissions and product limits match the shipped configuration', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    const privacy = fs.readFileSync(path.join(root, 'docs/PRIVACY_POLICY.md'), 'utf8');
    const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    const premium = fs.readFileSync(path.join(root, 'docs/PREMIUM.md'), 'utf8');
    const constantsContext = vm.createContext({});
    vm.runInContext(
        fs.readFileSync(path.join(root, 'src/shared/constants.js'), 'utf8'),
        constantsContext
    );
    const constants = vm.runInContext('Constants', constantsContext);

    for (const permission of manifest.permissions) {
        assert.match(privacy, new RegExp('\\| `' + permission + '` \\|'));
    }
    for (const permission of manifest.host_permissions) {
        const hostname = new URL(permission.replace('*', '')).hostname.replace(/^www\./, '');
        assert.match(privacy, new RegExp(hostname.replaceAll('.', '\\.')));
    }

    const limitRow = `| 24 saatlik unfollow limiti | ${constants.LIMITS.FREE_DAILY_LIMIT} | ${constants.LIMITS.PREMIUM_DAILY_LIMIT} |`;
    assert.ok(readme.includes(limitRow));
    assert.ok(premium.includes(limitRow));
});

test('every file referenced directly by the manifest exists', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    const references = [
        manifest.action.default_popup,
        manifest.background.service_worker,
        ...Object.values(manifest.icons),
        ...Object.values(manifest.action.default_icon),
        ...manifest.content_scripts.flatMap(script => script.js)
    ];

    for (const reference of references) {
        assert.equal(fs.existsSync(path.join(root, reference)), true, `Missing ${reference}`);
    }
});

test('popup local script and stylesheet references resolve inside the extension', () => {
    const popupPath = path.join(root, 'src/popup/popup.html');
    const html = fs.readFileSync(popupPath, 'utf8');
    const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map(match => match[1])
        .filter(reference => !reference.startsWith('http') && !reference.startsWith('#'));

    for (const reference of references) {
        const resolved = path.resolve(path.dirname(popupPath), reference);
        assert.equal(fs.existsSync(resolved), true, `Missing popup asset ${reference}`);
        assert.equal(resolved.startsWith(root + path.sep), true, `Asset escapes root: ${reference}`);
    }
});

test('all locales expose the same translation keys', () => {
    const translations = Object.fromEntries(languages.map(language => [
        language,
        flatten(JSON.parse(fs.readFileSync(path.join(root, `locales/${language}.json`), 'utf8')))
    ]));
    const expected = Object.keys(translations.tr).sort();

    for (const language of languages.slice(1)) {
        assert.deepEqual(Object.keys(translations[language]).sort(), expected);
    }

    const placeholders = text => [...new Set(text.match(/\{\w+\}/g))].sort();
    for (const language of languages) {
        for (const key of expected) {
            assert.ok(translations[language][key].trim(), `${language} ${key} is empty`);
            assert.deepEqual(
                placeholders(translations[language][key]), placeholders(translations.en[key]), `${language} ${key}`
            );
        }
    }
});

test('popup language follows the browser and falls back to English', async () => {
    const html = fs.readFileSync(path.join(root, 'src/popup/popup.html'), 'utf8');
    const options = [...html.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual([...options].sort(), [...languages].sort());

    const source = fs.readFileSync(path.join(root, 'src/shared/i18n.js'), 'utf8');
    const open = async (uiLanguage, { saved = {}, missing } = {}) => {
        const i18n = vm.runInNewContext(source + '\nI18n;', {
            Constants: { STORAGE_KEYS: { LANGUAGE: 'language' } },
            chrome: {
                i18n: { getUILanguage: () => uiLanguage },
                runtime: { getURL: file => path.join(root, file) },
                storage: { local: { get: async () => saved } }
            },
            console: { error() {} },
            document: { documentElement: {}, getElementById: () => null, querySelectorAll: () => [] },
            fetch: async file => ({
                ok: !missing || !file.endsWith(missing),
                json: async () => JSON.parse(fs.readFileSync(file, 'utf8'))
            })
        });
        await i18n.init();
        return [i18n.getLocale(), i18n.t('tabs.main')];
    };
    for (const [uiLanguage, expected] of [
        ['es', 'es'], ['es-419', 'es'], ['es-MX', 'es'], ['fr', 'fr'], ['fr-CA', 'fr'], ['de-AT', 'de'],
        ['tr', 'tr'], ['tr-TR', 'tr'], ['it', 'en'], ['ar', 'en'], ['pt-PT', 'en'], ['', 'en']
    ]) {
        assert.equal((await open(uiLanguage))[0], expected, uiLanguage);
    }
    assert.equal((await open('it', { saved: { language: 'tr' } }))[0], 'tr');
    assert.deepEqual(await open('es', { missing: 'es.json' }), ['en', 'Results']);
});

test('static popup text matches the English default', () => {
    const html = fs.readFileSync(path.join(root, 'src/popup/popup.html'), 'utf8');
    const english = flatten(JSON.parse(fs.readFileSync(path.join(root, 'locales/en.json'), 'utf8')));
    assert.match(html, /<html lang="en">/);
    for (const [, key, text] of html.matchAll(/data-i18n="([\w.]+)"[^>]*>([^<]*)<\//g)) {
        if (text.trim()) assert.equal(text.replaceAll('&amp;', '&'), english[key], key);
    }
});

test('Brazilian Portuguese is selectable, detected for Chrome pt-BR and saved across popup launches', async () => {
    const html = fs.readFileSync(path.join(root, 'src/popup/popup.html'), 'utf8');
    assert.match(html, /<option value="pt-BR"[^>]*>PT-BR<\/option>/);

    const source = fs.readFileSync(path.join(root, 'src/shared/i18n.js'), 'utf8');
    const storage = {};
    const languageSelect = { setAttribute() {} };
    const document = {
        documentElement: {},
        getElementById: () => languageSelect,
        querySelectorAll: () => []
    };
    const loadPopup = uiLanguage => vm.runInNewContext(source + '\nI18n;', {
        Constants: { STORAGE_KEYS: { LANGUAGE: 'language' } },
        chrome: {
            i18n: { getUILanguage: () => uiLanguage },
            runtime: { getURL: file => path.join(root, file) },
            storage: { local: {
                get: async () => storage,
                set: async data => Object.assign(storage, data)
            } }
        },
        document,
        fetch: async file => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) })
    });

    assert.equal(await loadPopup('en-US').init(), 'en');
    const popup = loadPopup('pt-br');
    assert.equal(await popup.init(), 'pt-BR');
    assert.equal(document.documentElement.lang, 'pt-BR');
    assert.equal(popup.t('scan.title'), 'Quem não segue você de volta');

    const englishPopup = loadPopup('en-US');
    await englishPopup.init();
    assert.equal(await englishPopup.setLocale('pt-BR'), true);
    assert.equal(storage.language, 'pt-BR');
    assert.equal(await loadPopup('de-DE').init(), 'pt-BR');
    assert.equal(languageSelect.value, 'pt-BR');
});

test('legacy batch pause controls are absent from the shipped extension', () => {
    const shippedText = [
        'src/shared/constants.js',
        'src/content/automation.js',
        'src/content/index.js',
        'src/popup/popup.html',
        'src/popup/popup.js',
        'src/popup/events.js',
        'src/popup/ui.js',
        ...localeFiles
    ].map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');

    assert.doesNotMatch(shippedText, /TEST_COMPLETE|CONTINUE_TEST|BATCH_SIZE|testModeAlert|continueBtn/);
});

test('release ZIP output is deterministic', t => {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-radar-release-'));
    t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
    const first = path.join(temporary, 'first.zip');
    const second = path.join(temporary, 'second.zip');
    const script = path.join(root, 'scripts/build_extension.py');

    for (const output of [first, second]) {
        const result = spawnSync('python3', [script, '--output', output], {
            cwd: root,
            encoding: 'utf8'
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
    }

    const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    assert.equal(digest(first), digest(second));
    assert.equal(fs.statSync(first).mode & 0o777, 0o644);
    assert.equal(fs.statSync(second).mode & 0o777, 0o644);

    const listing = spawnSync('python3', [
        '-c',
        'import sys,zipfile; print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))',
        first
    ], { encoding: 'utf8' });
    assert.equal(listing.status, 0, listing.stderr || listing.stdout);
    const archived = new Set(listing.stdout.trim().split('\n'));
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    const required = [
        'manifest.json',
        manifest.action.default_popup,
        manifest.background.service_worker,
        ...manifest.content_scripts.flatMap(scriptEntry => scriptEntry.js),
        ...localeFiles,
        ...chromeLocaleFiles
    ];
    required.forEach(file => assert.equal(archived.has(file), true, `ZIP is missing ${file}`));
    for (const file of archived) {
        assert.doesNotMatch(file, /^(tests|docs|scripts|dist|work)\//);
        assert.doesNotMatch(file, /(^|\/)\./);
    }
});
