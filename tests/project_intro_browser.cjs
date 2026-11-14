const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function openAbout(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('http://127.0.0.1:4173/#about', { waitUntil: 'networkidle' });
  await page.locator('#about.active').waitFor({ state: 'visible' });
  await page.locator('#about .source-code-card').nth(1).waitFor({ state: 'visible' });
  return { context, page, pageErrors };
}

async function readSharedNav(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/#home', { waitUntil: 'networkidle' });
  const values = await page.evaluate(() => {
    const read = selector => {
      const rect = document.querySelector(selector).getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    return {
      nav: read('.nav'),
      inner: read('.nav-inner'),
      logo: read('.nav .logo'),
      logoSymbol: read('.nav .logo-symbol'),
      links: read('.nav-links'),
      link: read('.nav-links a'),
      navFontSize: getComputedStyle(document.querySelector('.nav-links a')).fontSize,
      logoFontSize: getComputedStyle(document.querySelector('.nav .logo')).fontSize,
      navAppearance: (() => {
        const nav = getComputedStyle(document.querySelector('.nav'));
        return { background: nav.backgroundColor, border: nav.borderBottomColor, shadow: nav.boxShadow };
      })(),
      linkColor: getComputedStyle(document.querySelector('.nav-links [data-nav="demo"]')).color,
    };
  });
  await context.close();
  return values;
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const width of [1575, 1440, 1024, 800, 390, 2316]) {
    const { context, page, pageErrors } = await openAbout(browser, width);
    const state = await page.evaluate(() => {
      const stage = document.querySelector('#about .about-design-stage');
      const stageBottom = stage.getBoundingClientRect().bottom;
      const contentBottom = Math.max(...[...stage.children].map(child => child.getBoundingClientRect().bottom));
      const rect = selector => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const bounds = element.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom, width: bounds.width, height: bounds.height };
      };
      return {
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        stageSlack: stageBottom - contentBottom,
        issueCount: [...document.querySelectorAll('[data-about-count="issue"]')].map(node => node.textContent.trim()),
        commentCount: [...document.querySelectorAll('[data-about-count="comment"]')].map(node => node.textContent.trim()),
        codeCount: [...document.querySelectorAll('[data-about-count="code"]')].map(node => node.textContent.trim()),
        docCount: [...document.querySelectorAll('[data-about-count="doc"]')].map(node => node.textContent.trim()),
        modelAdvice: document.querySelector('#about .about-case-status [data-about-model]')?.textContent.trim(),
        admission: document.querySelector('#about .about-case-status [data-about-admission]')?.textContent.trim(),
        sourceCardCount: document.querySelectorAll('#about .source-code-card').length,
        workbenchBackdropCount: document.querySelectorAll('#about .workbench-backdrop').length,
        workbenchBackdropDisplays: [...document.querySelectorAll('#about .workbench-backdrop')].map(element => getComputedStyle(element).display),
        flowSection: rect('#about .about-flow'),
        boundarySection: rect('#about .about-boundary'),
        caseSection: rect('#about .about-case'),
        caseSectionNumber: document.querySelector('#about .about-case-heading .about-section-label span')?.textContent.trim(),
        navigationHeight: rect('.nav')?.height,
        navLinks: rect('.nav-links'),
        logo: rect('.nav .logo'),
        navGeometry: {
          nav: rect('.nav'),
          inner: rect('.nav-inner'),
          logo: rect('.nav .logo'),
          logoSymbol: rect('.nav .logo-symbol'),
          links: rect('.nav-links'),
          link: rect('.nav-links a'),
        },
        activeNav: rect('.nav [data-nav="about"]'),
        heroHeading: rect('#about .about-template-hero h1'),
        heroCopy: rect('#about .about-hero-copy'),
        workbench: rect('#about .workbench-window'),
        workbenchHeader: rect('#about .workbench-header'),
        workbenchRepo: rect('#about .workbench-repo'),
        workbenchTitle: rect('#about .workbench-window > h2'),
        workbenchTabs: rect('#about .workbench-tabs'),
        workbenchBody: rect('#about .workbench-body'),
        workbenchEvidence: rect('#about .workbench-evidence'),
        workbenchLogoMark: (() => {
          const mark = document.querySelector('#about .workbench-brand .logo-symbol');
          const before = getComputedStyle(mark, '::before');
          const after = getComputedStyle(mark, '::after');
          return { beforeTop: before.top, beforeHeight: before.height, beforeTransform: before.transform, afterContent: after.content };
        })(),
        readinessReason: rect('#about .readiness-reasons li'),
        readinessCard: rect('#about .readiness-card'),
        readinessLink: rect('#about .workbench-link'),
        evidencePanel: rect('#about .workbench-evidence'),
        caseCard: rect('#about .about-case-record'),
        developmentInsight: rect('#about .about-insight'),
        developmentTitleFontSize: getComputedStyle(document.querySelector('#about .about-insight > h2')).fontSize,
        developmentCopyFontSize: getComputedStyle(document.querySelector('#about .about-insight-copy > p')).fontSize,
        developmentQuestionMarginTop: getComputedStyle(document.querySelector('#about .about-questions')).marginTop,
        developmentQuestionFontSize: getComputedStyle(document.querySelector('#about .about-questions strong')).fontSize,
        developmentQuestionDetailFontSize: getComputedStyle(document.querySelector('#about .about-questions small')).fontSize,
        logoBar: (() => {
          const mark = getComputedStyle(document.querySelector('.nav .logo-symbol'), '::before');
          return { height: mark.height, transform: mark.transform };
        })(),
        workbenchShadow: getComputedStyle(document.querySelector('#about .workbench-window')).boxShadow,
        admissionLabelFontSize: getComputedStyle(document.querySelector('#about .admission-checklist strong')).fontSize,
        admissionDetailFontSize: getComputedStyle(document.querySelector('#about .admission-checklist small')).fontSize,
        evidenceSourceTitleFontSize: getComputedStyle(document.querySelector('#about .source-code-card-head strong')).fontSize,
        evidencePathFontSize: getComputedStyle(document.querySelector('#about .source-code-card-head a')).fontSize,
        evidenceCodeFontSize: getComputedStyle(document.querySelector('#about .source-code')).fontSize,
        evidenceTabsFontSize: getComputedStyle(document.querySelector('#about .evidence-preview-tabs span')).fontSize,
        evidenceSummaryFontSize: getComputedStyle(document.querySelector('#about .evidence-summary-point')).fontSize,
        evidenceCaptionFontSize: getComputedStyle(document.querySelector('#about .evidence-preview-caption')).fontSize,
        aboutDesignStage: rect('#about .about-design-stage'),
        evidencePreviewTopInset: (() => {
          const stage = document.querySelector('#about .about-design-stage').getBoundingClientRect();
          const preview = document.querySelector('#about .about-design-stage > .evidence-preview').getBoundingClientRect();
          return preview.top - stage.top;
        })(),
        aboutDesignPrinciples: rect('#about .about-design-principles'),
        evidenceTabsTopInset: (() => {
          const stage = document.querySelector('#about .about-design-stage').getBoundingClientRect();
          const tabs = document.querySelector('#about .evidence-preview-tabs').getBoundingClientRect();
          return tabs.top - stage.top;
        })(),
        evidenceTabTextTopInset: (() => {
          const stage = document.querySelector('#about .about-design-stage').getBoundingClientRect();
          const label = document.querySelector('#about .evidence-preview-tabs span');
          const range = document.createRange();
          range.selectNodeContents(label);
          return range.getBoundingClientRect().top - stage.top;
        })(),
        evidenceTabBodyGap: (() => {
          const tabs = document.querySelector('#about .about-design-stage .evidence-preview-tabs').getBoundingClientRect();
          const body = document.querySelector('#about .about-design-stage .evidence-preview-body').getBoundingClientRect();
          return body.top - tabs.bottom;
        })(),
        principleTitleFontSize: getComputedStyle(document.querySelector('#about .about-design-principles h3')).fontSize,
        principleCopyFontSize: getComputedStyle(document.querySelector('#about .about-design-principles p')).fontSize,
        principleIndexFontSize: getComputedStyle(document.querySelector('#about .about-design-principles li > span')).fontSize,
        principleItemAlignItems: getComputedStyle(document.querySelector('#about .about-design-principles li')).alignItems,
        principleListPaddingLeft: getComputedStyle(document.querySelector('#about .about-design-principles')).paddingLeft,
        principleListBorderLeft: getComputedStyle(document.querySelector('#about .about-design-principles')).borderLeft,
        principleListBorderTop: getComputedStyle(document.querySelector('#about .about-design-principles')).borderTop,
        principleListBorderBottom: getComputedStyle(document.querySelector('#about .about-design-principles')).borderBottom,
        principleItemBorders: [...document.querySelectorAll('#about .about-design-principles li')].map(item => {
          const style = getComputedStyle(item);
          return { top: style.borderTop, bottom: style.borderBottom };
        }),
        workbenchBackdropCount: document.querySelectorAll('#about .workbench-backdrop').length,
        workbenchProvenanceCount: document.querySelectorAll('#about .workbench-provenance').length,
        workbenchProvenanceDisplay: document.querySelector('#about .workbench-provenance') ? getComputedStyle(document.querySelector('#about .workbench-provenance')).display : 'none',
        artworkBounds: [...document.querySelectorAll('#about .workbench-backdrop, #about .workbench-provenance')].map(element => {
          const bounds = element.getBoundingClientRect();
          return { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom };
        }),
        benefits: rect('#about .about-benefits'),
        heroFontSize: getComputedStyle(document.querySelector('#about .about-template-hero h1')).fontSize,
        heroColor: getComputedStyle(document.querySelector('#about .about-template-hero h1')).color,
        navFontSize: getComputedStyle(document.querySelector('.nav-links a')).fontSize,
        logoFontSize: getComputedStyle(document.querySelector('.nav .logo')).fontSize,
        navAppearance: (() => {
          const nav = getComputedStyle(document.querySelector('.nav'));
          return { background: nav.backgroundColor, border: nav.borderBottomColor, shadow: nav.boxShadow };
        })(),
        linkColor: getComputedStyle(document.querySelector('.nav-links [data-nav="demo"]')).color,
        workbenchTitleFontSize: getComputedStyle(document.querySelector('#about .workbench-window > h2')).fontSize,
        workbenchRepoFontSize: getComputedStyle(document.querySelector('#about .workbench-repo')).fontSize,
        workbenchRepoIssueFontSize: getComputedStyle(document.querySelector('#about .workbench-repo small')).fontSize,
        workbenchTabFontSize: getComputedStyle(document.querySelector('#about .workbench-tabs span')).fontSize,
        evidenceTitleFontSize: getComputedStyle(document.querySelector('#about .workbench-evidence li strong')).fontSize,
        evidenceDetailFontSize: getComputedStyle(document.querySelector('#about .workbench-evidence li small')).fontSize,
        readinessTitleFontSize: getComputedStyle(document.querySelector('#about .readiness-title')).fontSize,
        benefitIconWidth: getComputedStyle(document.querySelector('#about .benefit-icon')).width,
        benefitTitleFontSize: getComputedStyle(document.querySelector('#about .about-benefit strong')).fontSize,
        viewport: innerWidth,
      };
    });

    assert.equal(state.documentWidth, width, `About page must not overflow horizontally at ${width}px`);
    assert.ok(state.stageSlack >= 0, `Evidence preview content must fit its panel at ${width}px`);
    assert.deepEqual(state.issueCount, ['1', '1'], 'Frozen case must show one Issue reference in both summaries');
    assert.deepEqual(state.commentCount, ['3', '3'], 'Frozen case must show three comment references in both summaries');
    assert.deepEqual(state.codeCount, ['3', '3'], 'Frozen case must show three source references in both summaries');
    assert.deepEqual(state.docCount, ['2', '2'], 'Frozen case must show two document references in both summaries');
    assert.equal(state.modelAdvice, '需要补充信息', 'Frozen case must show its model recommendation');
    assert.equal(state.admission, '暂不放行', 'Frozen case must show its admission decision');
    assert.equal(state.sourceCardCount, 2, 'Two detailed source excerpts should be visible');
    assert.equal(state.flowSection, null, `The redundant workflow section must be removed at ${width}px`);
    assert.equal(state.caseSectionNumber, '03', `The complete case section must be numbered 03 at ${width}px`);
    assert.ok(state.boundarySection && state.caseSection && Math.abs(state.caseSection.top - state.boundarySection.bottom) <= 1, `The complete case should follow the boundary section without a leftover gap at ${width}px`);
    if (width === 2316) {
      assert.ok(state.logo.right <= state.navLinks.left, 'About navigation items must not overlap when the viewport exceeds the navigation max width');
      assert.ok(state.workbenchTitle.height <= 60, 'Issue title must stay on one line when the CSS viewport exceeds the content max width');
      assert.ok(state.readinessReason.height <= 70, 'Readiness reasons must not grow with the viewport after the content width is capped');
      assert.ok(state.workbench.height <= 760, 'The first-screen workbench must keep its intended height beyond the content max width');
      assert.equal(state.workbenchProvenanceCount, 0, 'The provenance badge should be removed from the project preview');
      assert.ok(state.benefits.height <= 160, 'The feature strip must scale with the content container, not the uncapped viewport');
    }
    if ([390, 800, 1024, 1440, 2316].includes(width)) {
      const sharedNav = await readSharedNav(browser, width);
      assert.deepEqual(state.navGeometry, {
        nav: sharedNav.nav,
        inner: sharedNav.inner,
        logo: sharedNav.logo,
        logoSymbol: sharedNav.logoSymbol,
        links: sharedNav.links,
        link: sharedNav.link,
      }, `About navigation must use the same size and geometry as the shared navigation at ${width}px`);
      assert.equal(state.navFontSize, sharedNav.navFontSize, 'About navigation labels must use the shared font size');
      assert.equal(state.logoFontSize, sharedNav.logoFontSize, 'About logo must use the shared font size');
      assert.deepEqual(state.navAppearance, sharedNav.navAppearance, 'About navigation background and border must match the shared navigation');
      assert.equal(state.linkColor, sharedNav.linkColor, 'About navigation labels must use the shared text color');
    }
    if (width === 1440) {
      assert.ok(state.evidencePreviewTopInset >= 8, 'The evidence preview top border must sit clearly below the outer frame border');
      assert.ok(Math.abs(state.navigationHeight - 63) <= 2, 'About navigation should match the shared desktop bar');
      assert.ok(state.logo.left >= 32 && state.logo.left < 130, 'About logo should align with the shared page container');
      assert.ok(state.activeNav.right <= width - 32, 'About navigation should stay inside the shared page margins');
      assert.ok(state.heroHeading.left >= 32 && state.heroHeading.left < 130, 'Hero headline should align with the shared page container');
      assert.ok(state.workbench.left > width * .4 && state.workbench.width >= 600 && state.workbench.width <= 760, 'Workbench should use the larger but contained hero column');
      assert.ok(state.workbench.top > state.navigationHeight && state.workbench.height >= 420, 'Workbench should have room for readable evidence and decision content');
      assert.ok(state.readinessLink.top >= state.readinessCard.bottom, 'The full-judgment link should sit below the outlined readiness card');
      assert.equal(state.workbenchProvenanceCount, 0, 'The provenance badge should be removed from the project preview');
      assert.equal(state.workbenchProvenanceDisplay, 'none', 'The provenance badge should not render');
      assert.ok(state.workbenchBody.top - state.workbench.top <= 202, 'The Issue summary strip should move upward toward the evidence panels');
      assert.ok(state.workbenchEvidence.top - state.workbenchBody.top >= 12, 'The preview tabs rule must stay visibly separate from the evidence panel border');
      assert.deepEqual(state.workbenchLogoMark, { beforeTop: '8px', beforeHeight: '3px', beforeTransform: 'none', afterContent: 'none' }, 'The preview logo must match the navigation mark');
        assert.deepEqual(state.workbenchBackdropDisplays, ['none', 'none'], 'The workbench should not show purple backing sheets');
        assert.ok(state.artworkBounds.every(bounds => bounds.left >= 0 && bounds.right <= width), 'Workbench backing and provenance label must stay in the viewport');
      assert.ok(state.benefits.top >= 700 && state.benefits.top <= 830, 'Feature strip should follow the hero without an oversized empty gap');
      assert.ok(Math.abs((state.benefits.bottom - state.benefits.top) - 114) <= 5, 'Feature strip should use the compact desktop rhythm');
      assert.ok(state.caseCard.height >= 160, 'The closing case summary should have enough room for its evidence and states');
      assert.ok(parseFloat(state.heroFontSize) >= 90, 'Hero heading should match the larger editorial type scale');
      assert.equal(state.heroColor, 'rgb(1, 4, 35)', 'Hero heading should use the reference navy');
      assert.ok(parseFloat(state.benefitIconWidth) >= 70, 'Feature icons should match the larger reference artwork');
      assert.ok(parseFloat(state.benefitTitleFontSize) >= 22, 'Feature titles should match the reference text scale');
      assert.ok(parseFloat(state.navFontSize) <= 17, 'Navigation should match the shared type scale');
      assert.ok(parseFloat(state.workbenchTitleFontSize) >= 25, 'The Issue title should remain readable in the product preview');
      assert.ok(parseFloat(state.workbenchRepoFontSize) >= 17, 'The repository metadata should be larger');
      assert.ok(parseFloat(state.workbenchRepoIssueFontSize) >= 17, 'The Issue number should be larger');
      assert.ok(parseFloat(state.workbenchTabFontSize) >= 15, 'The preview tabs should be larger');
      assert.ok(parseFloat(state.evidenceTitleFontSize) >= 17, 'Evidence categories should remain readable in the product preview');
      assert.ok(parseFloat(state.evidenceDetailFontSize) >= 15, 'Evidence descriptions should remain readable in the product preview');
      assert.ok(parseFloat(state.readinessTitleFontSize) >= 21, 'The decision status should have clear visual priority');
      assert.ok(Math.abs(state.workbench.right - state.benefits.right) <= 5, `The workbench should align with the divider below it (preview ${state.workbench.right}, divider ${state.benefits.right})`);
      assert.equal(state.workbenchShadow, 'none', 'The workbench should not cast a shadow below the preview');
      assert.deepEqual(state.logoBar, { height: '3px', transform: 'none' }, 'The project introduction logo should use the reference bar mark');
      assert.ok(state.developmentInsight.height <= 230, 'The development insight row should use less vertical whitespace');
      assert.ok(parseFloat(state.developmentTitleFontSize) >= 54, 'The development insight title should be larger');
      assert.ok(parseFloat(state.developmentCopyFontSize) >= 24, 'The development insight explanation should be larger');
      assert.ok(parseFloat(state.developmentQuestionMarginTop) <= 12, 'The development questions should sit closer to the explanation');
      assert.ok(parseFloat(state.developmentQuestionFontSize) >= 22, 'The development questions should be larger');
      assert.ok(parseFloat(state.developmentQuestionDetailFontSize) >= 18, 'The development question details should be larger');
      assert.ok(parseFloat(state.admissionLabelFontSize) >= 17, 'The admission diagram labels should be larger');
      assert.ok(parseFloat(state.admissionDetailFontSize) >= 14, 'The admission diagram descriptions should be larger');
      assert.ok(state.evidenceTabsTopInset <= 14, 'The evidence tabs should remain near the top of the outer frame');
      assert.ok(state.evidenceTabTextTopInset <= 24, 'The evidence tab labels should remain near the top edge');
      assert.ok(state.evidenceTabBodyGap >= 12, 'The mechanism tab rule must stay visibly separate from the first evidence card');
      assert.ok(parseFloat(state.evidenceTabsFontSize) >= 17, 'The evidence preview tabs should be larger');
      assert.ok(parseFloat(state.evidenceSourceTitleFontSize) >= 18, 'The evidence preview titles should be larger');
      assert.ok(parseFloat(state.evidencePathFontSize) >= 15, 'The evidence preview paths should be larger');
      assert.ok(parseFloat(state.evidenceCodeFontSize) >= 14, 'The evidence preview code should be larger');
      assert.ok(parseFloat(state.evidenceSummaryFontSize) >= 15, 'The evidence preview requirements should be larger');
      assert.ok(parseFloat(state.evidenceCaptionFontSize) >= 14, 'The evidence preview notes should be larger');
      assert.ok(parseFloat(state.principleTitleFontSize) >= 22, 'The mechanism principles should have larger titles');
      assert.ok(parseFloat(state.principleCopyFontSize) >= 17, 'The mechanism principles should have larger descriptions');
      assert.ok(parseFloat(state.principleIndexFontSize) >= 19, 'The mechanism principle numbers should be larger');
      assert.equal(state.principleItemAlignItems, 'center', 'The mechanism principle content should be vertically centered');
      assert.ok(parseFloat(state.principleListPaddingLeft) >= 28, 'The mechanism principle numbers should be offset from the left rule');
      assert.notEqual(state.principleListBorderLeft, '0px none rgb(1, 4, 35)', 'The mechanism principles should retain a left guide rule');
      assert.equal(state.principleListBorderTop, '0px none rgb(1, 4, 35)', 'The mechanism principles should not have an outer top rule');
      assert.equal(state.principleListBorderBottom, '0px none rgb(1, 4, 35)', 'The mechanism principles should not have an outer bottom rule');
      assert.equal(state.principleItemBorders.filter(border => border.top !== '0px none rgb(1, 4, 35)').length, 2, 'The mechanism principles should have exactly two separators');
      assert.ok(Math.abs(state.aboutDesignPrinciples.height - state.aboutDesignStage.height) <= 2, 'The mechanism principles should match the evidence panel height');
    }
    if (width === 1024) {
      assert.equal(state.workbenchProvenanceCount, 0, 'The provenance badge should be removed at tablet width');
      assert.ok(state.workbenchBody.top - state.workbench.top <= 175, 'The tablet Issue summary strip should move upward toward the evidence panels');
      assert.ok(parseFloat(state.workbenchRepoFontSize) >= 13, 'The tablet repository metadata should remain readable');
      assert.ok(parseFloat(state.workbenchTabFontSize) >= 14, 'The tablet preview tabs should remain readable');
      assert.ok(parseFloat(state.developmentCopyFontSize) >= 22, 'The tablet development explanation should remain prominent');
      assert.ok(parseFloat(state.developmentQuestionFontSize) >= 20, 'The tablet development questions should remain prominent');
      assert.ok(parseFloat(state.developmentQuestionDetailFontSize) >= 17, 'The tablet development details should remain prominent');
    }
    if (width === 390) {
      assert.ok(parseFloat(state.developmentCopyFontSize) >= 17, 'The mobile development explanation should remain readable');
      assert.ok(parseFloat(state.developmentQuestionFontSize) >= 16, 'The mobile development questions should remain readable');
      assert.ok(parseFloat(state.developmentQuestionDetailFontSize) >= 14, 'The mobile development details should remain readable');
    }
    assert.deepEqual(pageErrors, [], `About page should not raise browser errors at ${width}px`);
    await context.close();
  }
  await browser.close();
  console.log('About template browser checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
