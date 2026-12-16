# Tableau workbook schema, for the Tableau kit tests

- `twb_2026.1.0.xsd` and `LICENSE.txt` are copied unchanged from github.com/tableau/tableau-document-schemas
  (schemas/2026_1, commit 40ed4ca1a86996d6e57af1cdb95145e8696bab3c, 9 Dec 2026). Apache License 2.0.
- That schema imports two namespaces without giving a file. `xml.xsd` declares the standard xml:base, xml:lang,
  xml:space and xml:id attributes. `user.xsd` is our stand-in for Tableau's user namespace, which the repository does not
  publish: it lets any user: attribute through. Sentinel's workbook uses no user: attributes.
- tests/sentinel/tableau-kit.test.ts points the imports at these two files in a temporary copy and runs xmllint.
