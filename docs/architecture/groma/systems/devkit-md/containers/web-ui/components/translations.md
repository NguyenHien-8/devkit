---
type: C4 Component
title: Translations
status: stable
tags:
  - web
  - controls
groma:
  id: translations
  parent: web-ui
  code:
    - scanner: react
      file: src/shared/web/components/LanguageSwitcher.tsx
    - scanner: typescript
      file: src/shared/web/components/LanguageSwitcher.tsx
      symbol: LanguageSwitcher
    - scanner: react
      file: src/shared/web/contexts/I18nContext.tsx
    - scanner: typescript
      file: src/shared/web/contexts/I18nContext.tsx
    - scanner: typescript
      file: src/shared/web/i18n/index.ts
    - scanner: typescript
      file: src/shared/web/i18n/locales/de.ts
      symbol: de
    - scanner: typescript
      file: src/shared/web/i18n/locales/en.ts
    - scanner: typescript
      file: src/shared/web/i18n/locales/es.ts
      symbol: es
    - scanner: typescript
      file: src/shared/web/i18n/locales/fr.ts
      symbol: fr
    - scanner: typescript
      file: src/shared/web/i18n/locales/it.ts
      symbol: it
    - scanner: typescript
      file: src/shared/web/i18n/locales/ja.ts
      symbol: ja
    - scanner: typescript
      file: src/shared/web/i18n/locales/ko.ts
      symbol: ko
    - scanner: typescript
      file: src/shared/web/i18n/locales/pt-BR.ts
      symbol: ptBR
    - scanner: typescript
      file: src/shared/web/i18n/locales/zh-CN.ts
      symbol: zhCN
    - scanner: typescript
      file: src/shared/web/i18n/locales/vi.ts
      symbol: vi
    - scanner: typescript
      file: src/shared/web/i18n/locales/tr.ts
      symbol: tr
  color: pink
  icon: translate
description: Interface languages and English fallback
---

Pages ask for text by key. The browser language applies until a person chooses a language in the sidebar or Settings. Turkish includes the Markdown editor toolbar. Vietnamese covers Projects, navigation and initialization. Other pages use English where a translation is unavailable. User content stays unchanged.
