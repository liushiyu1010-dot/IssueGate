const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const URL = 'http://127.0.0.1:4173/#home';
const VIEWPORTS = [1811, 1440, 1100, 1037, 1024, 390];

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(5000);
    await page.goto(URL);
    const process = page.locator('.home-process');
    await process.waitFor({ state: 'visible' });

    const title = process.locator('.process-heading-title');
    await assertVisible(title);
    assert.equal((await title.innerText()).trim(),
      '从问题到下一步建议。');
    assert.equal((await process.locator('.process-heading-subtitle').innerText()).trim(),
      '三个步骤，看清开发前需要确认什么。');
    await assertVisible(process.locator('.process-readonly'));

    const stages = process.locator('.process-visual-flow > .process-visual-stage');
    assert.equal(await stages.count(), 3, 'The visual flow must show Issue, evidence, and admission stages');
    const issue = stages.nth(0);
    await assertVisible(issue.locator('.issue-context-card'));
    await assertVisible(issue.locator('.discussion-context-card'));
    assert.match(await issue.innerText(), /问题描述与讨论上下文/);
    assert.match(await issue.innerText(), /公开 Issue/);
    assert.match(await issue.innerText(), /只读获取/);
    assert.match(await issue.innerText(), /读取问题描述与讨论，识别需要补充的信息。/);
    const issueLink = issue.locator('a[href="https://github.com/vercel/next.js/issues/56283"]');
    assert.equal(await issueLink.count(), 1,
      'The Issue context should retain its public GitHub source link');
    assert.equal((await issueLink.innerText()).trim(), 'GitHub Issue 链接');

    const evidence = stages.nth(1);
    await assertVisible(evidence.locator('.evidence-reference-panel'));
    await assertVisible(evidence.locator('.code-evidence-card'));
    assert.equal(await evidence.locator('.evidence-reference-row').count(), 3,
      'Evidence should include source, documentation, and prior discussion');
    assert.match(await evidence.innerText(), /router\.refresh\(\)/);
    assert.match(await evidence.innerText(), /packages\/next\/src\/client\/router\.ts/);

    const admission = stages.nth(2);
    await assertVisible(admission.locator('.preflight-panel'));
    await assertVisible(admission.locator('.manual-confirm-card'));
    assert.equal(await admission.locator('.preflight-checklist > li').count(), 4,
      'The preflight panel should show three checks and one missing-information state');
    assert.match(await admission.innerText(), /需要补充信息/);

    const steps = process.locator('.process-steps > .process-step');
    assert.equal(await steps.count(), 3, 'The lower explanation row must preserve three steps');
    for (const [index, title] of ['提交问题', '核验证据', '确认下一步'].entries()) {
      const step = steps.nth(index);
      assert.equal((await step.locator('h3').innerText()).trim(), title);
      await assertVisible(step.locator('.process-tag'));
    }

    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const layout = await page.evaluate(() => {
        const rect = selector => {
          const value = document.querySelector(selector).getBoundingClientRect();
          return { x: value.x, y: value.y, width: value.width, height: value.height, right: value.right };
        };
        return {
          viewport: innerWidth,
          document: document.documentElement.scrollWidth,
          caseRecord: rect('.home-case-record'),
          process: rect('.home-process'),
          footer: rect('.home-footer'),
          flow: rect('.process-visual-flow'),
          outgoingArrow: rect('.process-visual-arrow-two'),
          stages: [...document.querySelectorAll('.process-visual-stage')].map(node => {
            const value = node.getBoundingClientRect();
            return { x: value.x, width: value.width, right: value.right };
          }),
          steps: [...document.querySelectorAll('.process-copy')].map(node => {
            const value = node.getBoundingClientRect();
            return { x: value.x, y: value.y, width: value.width, height: value.height, right: value.right };
          }),
          visualCards: [
            '.issue-context-card',
            '.discussion-context-card',
            '.evidence-reference-panel',
            '.code-evidence-card',
            '.preflight-panel',
          ].map(selector => rect(selector)),
          tags: [...document.querySelectorAll('.process-tag')].map(node => {
            const value = node.getBoundingClientRect();
            return { x: value.x, y: value.y, width: value.width, height: value.height, bottom: value.bottom };
          }),
          discussionRows: [...document.querySelectorAll('.discussion-lines span')]
            .map(node => getComputedStyle(node).backgroundColor),
          codeTypography: {
            quote: getComputedStyle(document.querySelector('.code-evidence-card blockquote')).fontSize,
            snippet: getComputedStyle(document.querySelector('.code-evidence-snippet code')).fontSize,
          },
          clippedCodeLines: [...document.querySelectorAll('.code-evidence-snippet code span, .code-evidence-snippet code b')]
            .some(node => node.scrollWidth > node.clientWidth),
        };
      });
      assert.equal(layout.document, width, `The process section must not overflow at ${width}px`);
      assert.ok(Math.abs(layout.process.x - layout.caseRecord.x) < 1,
        `The process section should align with the case record at ${width}px`);
      assert.ok(Math.abs(layout.process.width - layout.caseRecord.width) < 1,
        `The process section should match the case record width at ${width}px`);
      assert.ok(Math.abs(layout.footer.x - layout.caseRecord.x) < 1,
        `The footer should share the case record alignment at ${width}px`);
      assert.ok(Math.abs(layout.footer.width - layout.caseRecord.width) < 1,
        `The footer should share the case record width at ${width}px`);
      assert.equal(layout.stages.length, 3);
      assert.equal(layout.steps.length, 3);
      if (width > 768) {
        assert.ok(layout.flow.width > 900, 'The desktop visual flow should use a wide three-stage canvas');
        assert.ok(layout.stages[0].right < layout.stages[1].x, 'Issue and evidence stages should remain distinct');
        assert.ok(layout.stages[1].right < layout.stages[2].x, 'Evidence and preflight stages should remain distinct');
        assert.ok(layout.steps.every(step => Math.abs(step.y - layout.steps[0].y) < 1),
          'The three lower explanations should share one aligned row');
      }
      if (width >= 960) {
        const [issueCard, discussionCard, evidencePanel, codeCard, preflightPanel] = layout.visualCards;
        assert.ok(layout.flow.height <= 280, 'The visual cards should match the compact reference height');
        assert.ok(issueCard.width <= width * 0.23, 'The Issue card should remain compact');
        assert.ok(discussionCard.x <= issueCard.right + 8 && discussionCard.right > issueCard.right,
          'The discussion card should peek out from behind the Issue card');
        assert.ok(codeCard.x >= evidencePanel.right && codeCard.x - evidencePanel.right <= 24,
          'The excerpt should sit beside the evidence list with a narrow gap');
        assert.ok(preflightPanel.right <= layout.flow.right + 1,
          'The admission card should stay within the aligned process canvas');
        assert.ok(layout.steps.every(step => step.height <= 160), 'The explanation row should keep a compact height');
        assert.ok(layout.tags.every((tag, index) => tag.y <= layout.steps[index].y + 130),
          'Step tags should sit higher within the explanation row');
        assert.ok(layout.tags.every(tag => tag.bottom <= layout.footer.y - 8),
          'Step tags should leave a visible gap above the footer rule');
        assert.ok(layout.discussionRows.every(color => color !== 'rgba(0, 0, 0, 0)'),
          'Discussion rows should have visible grouping behind their summaries');
        assert.equal(layout.clippedCodeLines, false,
          'The source excerpt should remain fully readable inside its card');
        if (width <= 1100) {
          assert.ok(layout.outgoingArrow.x - codeCard.right >= 1,
            'The source excerpt should not collide with the outgoing arrow');
          assert.ok(preflightPanel.x - (layout.outgoingArrow.x + layout.outgoingArrow.width) >= 1,
            'The outgoing arrow should keep a gap before the admission card');
          assert.ok(parseFloat(layout.codeTypography.quote) >= 10,
            'The code explanation should remain readable on compact desktop widths');
          assert.ok(parseFloat(layout.codeTypography.snippet) >= (width >= 1024 ? 9 : 8),
            'The source excerpt should remain readable on compact desktop widths');
        }
        assert.ok(codeCard.y + codeCard.height <= layout.flow.y + layout.flow.height + 1,
          'The source excerpt should remain inside the visual-flow frame');
      }
      if (width === 1811) {
        const issueCard = await page.locator('.issue-context-card').boundingBox();
        const discussionCard = await page.locator('.discussion-context-card').boundingBox();
        const evidenceCard = await page.locator('.evidence-reference-panel').boundingBox();
        const codeCard = await page.locator('.code-evidence-card').boundingBox();
        const outgoingArrow = await page.locator('.process-visual-arrow-two').boundingBox();
        const preflightCard = await page.locator('.preflight-panel').boundingBox();
        assert.ok(Math.abs(layout.flow.width - layout.caseRecord.width) < 1,
          'The wide desktop flow should match the case record width');
        assert.ok(discussionCard.x <= issueCard.x + issueCard.width + 8 && discussionCard.x > issueCard.x,
          'The discussion summary should peek out from the Issue card edge');
        assert.ok(codeCard.x >= evidenceCard.x + evidenceCard.width && codeCard.x - evidenceCard.x - evidenceCard.width <= 24,
          'The source excerpt should sit beside the evidence list without covering it');
        assert.ok(codeCard.x + codeCard.width < outgoingArrow.x,
          'The transition arrow must not cross the code excerpt');
        assert.ok(outgoingArrow.x + outgoingArrow.width < preflightCard.x,
          'The transition arrow must stay in the space before the preflight panel');
        await process.screenshot({ path: 'artifacts/home-process-template-1811.png' });
        await page.screenshot({ path: 'artifacts/home-process-width-alignment-1811.png', fullPage: true });
      }
      if (width === 1037 || width === 1024 || width === 390) {
        await process.screenshot({ path: `artifacts/home-process-template-${width}.png` });
      }
      if (width === 390) {
        assert.ok(layout.flow.height > 500, 'Mobile should stack the three complete visual stages');
        assert.ok(layout.steps[1].y > layout.steps[0].y && layout.steps[2].y > layout.steps[1].y,
          'Mobile step explanations should follow the visual stages in reading order');
      }
      if (width === 1440) {
        const [issueCard, discussionCard, evidencePanel, codeCard, preflightPanel] = layout.visualCards;
        assert.ok(layout.flow.height <= 280, 'The visual cards should match the compact reference height');
        assert.ok(issueCard.width <= 320, 'The Issue card should remain compact');
        assert.ok(discussionCard.x >= issueCard.right - 24,
          'The discussion card should be mostly exposed behind the Issue card');
        assert.ok(evidencePanel.width <= 230, 'The evidence list should leave room for its adjacent excerpt');
        assert.ok(codeCard.width >= 160, 'The excerpt should have enough width to read as a separate reference card');
        assert.ok(codeCard.x >= evidencePanel.right && codeCard.x - evidencePanel.right <= 24,
          'The excerpt should sit beside the evidence list with a narrow gap');
        assert.ok(preflightPanel.width >= 330, 'The admission card should match the wider reference panel');
        assert.ok(layout.steps.every(step => step.height <= 160), 'The explanation row should keep a compact height');
        assert.ok(layout.tags.every((tag, index) => tag.y <= layout.steps[index].y + 130),
          'Step tags should sit higher within the explanation row');
        await page.screenshot({ path: 'artifacts/home-process-template-1440.png', fullPage: true });
      }
    }
  } finally {
    await browser.close();
  }
  console.log('Product process template checks passed.');
})().catch(error => { console.error(error); process.exit(1); });

async function assertVisible(locator) {
  await locator.waitFor({ state: 'visible' });
  assert.equal(await locator.isVisible(), true, 'Expected process content to be visible');
}
