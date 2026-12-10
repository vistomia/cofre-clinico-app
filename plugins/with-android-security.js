const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
} = require('expo/config-plugins');

const BACKUP_RULES_FILENAME = 'cofre_clinico_backup_rules.xml';
const DATA_EXTRACTION_RULES_FILENAME = 'cofre_clinico_data_extraction_rules.xml';

const FULL_BACKUP_CONTENT_XML = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <exclude domain="root" path="." />
    <exclude domain="file" path="." />
    <exclude domain="database" path="." />
    <exclude domain="sharedpref" path="." />
    <exclude domain="external" path="." />
</full-backup-content>
`;

const DATA_EXTRACTION_RULES_XML = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup disableIfNoEncryptionCapabilities="true">
        <exclude domain="root" path="." />
        <exclude domain="file" path="." />
        <exclude domain="database" path="." />
        <exclude domain="sharedpref" path="." />
        <exclude domain="external" path="." />
    </cloud-backup>
    <device-transfer>
        <exclude domain="root" path="." />
        <exclude domain="file" path="." />
        <exclude domain="database" path="." />
        <exclude domain="sharedpref" path="." />
        <exclude domain="external" path="." />
    </device-transfer>
</data-extraction-rules>
`;

const REQUIRED_TOOLS_REPLACE = [
  'android:allowBackup',
  'android:fullBackupContent',
  'android:dataExtractionRules',
];

function mergeToolsReplace(existingValue, requiredAttrs) {
  const tokens = new Set(
    (existingValue || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  );

  for (const attr of requiredAttrs) {
    tokens.add(attr);
  }

  return Array.from(tokens).join(',');
}

function withAndroidBackupDisabled(config) {
  config = withAndroidManifest(config, (modConfig) => {
    modConfig.modResults = AndroidConfig.Manifest.ensureToolsAvailable(modConfig.modResults);
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults);

    mainApplication.$['android:allowBackup'] = 'false';
    mainApplication.$['android:fullBackupContent'] = '@xml/cofre_clinico_backup_rules';
    mainApplication.$['android:dataExtractionRules'] = '@xml/cofre_clinico_data_extraction_rules';
    mainApplication.$['tools:replace'] = mergeToolsReplace(
      mainApplication.$['tools:replace'],
      REQUIRED_TOOLS_REPLACE
    );

    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml'
      );

      await fs.promises.mkdir(xmlDir, { recursive: true });
      await Promise.all([
        fs.promises.writeFile(
          path.join(xmlDir, BACKUP_RULES_FILENAME),
          FULL_BACKUP_CONTENT_XML,
          'utf8'
        ),
        fs.promises.writeFile(
          path.join(xmlDir, DATA_EXTRACTION_RULES_FILENAME),
          DATA_EXTRACTION_RULES_XML,
          'utf8'
        ),
      ]);

      return modConfig;
    },
  ]);

  return config;
}

module.exports = withAndroidBackupDisabled;
