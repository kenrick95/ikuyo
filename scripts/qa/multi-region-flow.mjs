// Browser checks against a local Ikuyo build with fictional API data.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const toolsDir = process.env.IKUYO_QA_TOOLS_DIR || process.cwd();
const { chromium } = createRequire(path.resolve(toolsDir, 'package.json'))(
  'playwright',
);
const base = process.env.IKUYO_QA_URL || 'http://127.0.0.1:5199';
const output =
  process.env.IKUYO_QA_OUTPUT || 'docs/screenshots/multi-region-trip';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.IKUYO_QA_BROWSER,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 940 },
  colorScheme: 'light',
  reducedMotion: 'reduce',
  locale: 'en-SG',
});
page.setDefaultTimeout(8000);
await page.clock.setFixedTime(new Date('2026-05-03T06:00:00Z'));
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

const user = {
  id: 'mock-user',
  handle: 'alex',
  email: 'alex@example.test',
  activated: true,
  preferredRegion: 'SG',
  preferredCurrency: 'SGD',
  preferredTimeZone: 'Asia/Singapore',
  experimentalFeatures: false,
};
const taipei = {
  id: '15d2ddfb-3061-46a1-9004-41acb07e3a10',
  name: 'Taipei',
  region: 'TW',
  timeZone: 'Asia/Taipei',
  currency: 'TWD',
  startsOn: '2026-05-06',
  startsAtTime: '15:40',
  startsAtMs: Date.parse('2026-05-06T15:40:00+08:00'),
};
const activity = (
  id,
  title,
  start,
  end,
  timeZoneStart,
  timeZoneEnd = timeZoneStart,
  props = {},
) => ({
  id,
  title,
  timeZoneStart,
  timeZoneEnd,
  timestampStart: Date.parse(start),
  timestampEnd: Date.parse(end),
  description: '',
  createdAt: 1,
  lastUpdatedAt: 1,
  ...props,
});
let trip = {
  id: 'mock-tokyo-taipei',
  title: 'Tokyo and Taipei',
  region: 'JP',
  currency: 'JPY',
  originCurrency: 'SGD',
  originRegion: 'SG',
  originTimeZone: 'Asia/Singapore',
  timeZone: 'Asia/Tokyo',
  timestampStart: Date.parse('2026-05-03T00:00:00+09:00'),
  timestampEnd: Date.parse('2026-05-09T00:00:00+09:00'),
  destinations: [taipei],
  sharingLevel: 0,
  activity: [
    activity(
      'asakusa',
      'Senso-ji',
      '2026-05-03T10:00+09:00',
      '2026-05-03T12:00+09:00',
      'Asia/Tokyo',
      'Asia/Tokyo',
      { icon: '⛩️', location: 'Asakusa' },
    ),
    activity(
      'ramen',
      'Late-night ramen',
      '2026-05-06T00:30+09:00',
      '2026-05-06T01:30+09:00',
      'Asia/Tokyo',
      'Asia/Tokyo',
      { icon: '🍜', location: 'Shinjuku' },
    ),
    activity(
      'flight',
      'Flight to Taipei',
      '2026-05-06T13:20+09:00',
      '2026-05-06T15:40+08:00',
      'Asia/Tokyo',
      'Asia/Taipei',
      {
        flags: 4,
        icon: '✈️',
        location: 'Tokyo Haneda',
        locationDestination: 'Taipei Songshan',
      },
    ),
    activity(
      'market',
      'Raohe Night Market',
      '2026-05-06T18:00+08:00',
      '2026-05-06T20:00+08:00',
      'Asia/Taipei',
      'Asia/Taipei',
      { icon: '🏮', location: 'Songshan' },
    ),
    activity(
      'park',
      'Daan Forest Park',
      '2026-05-07T10:00+08:00',
      '2026-05-07T12:00+08:00',
      'Asia/Taipei',
      'Asia/Taipei',
      { icon: '🌳', location: 'Taipei' },
    ),
  ],
  accommodation: [],
  macroplan: [],
  expense: [],
  people: [
    {
      id: 'alex',
      name: 'Alex',
      userId: user.id,
      isParticipant: true,
      accountType: 'registered',
      hasAccount: true,
      handle: 'alex',
    },
  ],
  expenseLedger: {
    currencies: [],
    payments: [],
    splitCount: 0,
    expenseCount: 0,
  },
  taskList: [],
  tripUser: [{ id: 'mock-member', role: 0, user }],
  commentGroup: [],
};
const tripUrl = `/trip/${trip.id}`;
let submitted;
const tripUpdates = [];
const submittedExpenses = [];
const submittedActivities = [];
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== base) return route.abort();
  if (!url.pathname.startsWith('/api/')) return route.continue();
  const respond = (json, status = 200) => route.fulfill({ status, json });
  const method = route.request().method();
  if (url.pathname === '/api/auth/me')
    return respond({ user, registrationEnabled: true });
  if (url.pathname === '/api/csrf-token')
    return respond({ token: 'mock-token' });
  if (url.pathname === '/api/sync')
    return respond({ changes: [], nextCursor: 1 });
  if (url.pathname === '/api/users/me/preferences' && method === 'PUT') {
    const { experimentalFeatures } = route.request().postDataJSON();
    if (experimentalFeatures !== undefined)
      user.experimentalFeatures = experimentalFeatures;
    return respond(user);
  }
  if (url.pathname === '/api/trips' && method === 'POST') {
    submitted = route.request().postDataJSON();
    return respond({ id: trip.id }, 201);
  }
  if (url.pathname === `/api/trips/${trip.id}`) {
    if (method === 'PUT') {
      const update = route.request().postDataJSON();
      tripUpdates.push(update);
      trip = { ...trip, ...update };
    }
    return respond(trip);
  }
  if (method === 'POST' && url.pathname.endsWith('/expenses')) {
    const expense = route.request().postDataJSON();
    submittedExpenses.push(expense);
    return respond({ id: expense.id }, 201);
  }
  if (method === 'POST' && url.pathname.endsWith('/activities')) {
    const activity = route.request().postDataJSON();
    submittedActivities.push(activity);
    return respond({ id: activity.id }, 201);
  }
  if (url.pathname.startsWith('/api/users/me')) return respond({ user });
  return respond({ data: [] });
});

const shot = (filename, clip) =>
  page.screenshot({
    path: path.join(output, filename),
    animations: 'disabled',
    clip,
  });
const select = async (label, option) => {
  await page.getByRole('combobox', { name: label }).click();
  await page
    .getByRole('option', { name: option, exact: typeof option === 'string' })
    .click();
};
async function pickDate(trigger, date, hour, minute) {
  await trigger.click();
  await page.locator(`button[data-date="${date}"]`).click();
  if (hour !== undefined)
    await page.getByLabel(`${hour} o'clock`, { exact: true }).click();
  if (minute !== undefined)
    await page.getByLabel(`${minute} minutes`, { exact: true }).click();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
}

const destinationName = page.getByLabel('Destination name (optional)', {
  exact: true,
});
const destinationStartDate = page.getByRole('button', {
  name: /Destination start date:/,
});
const destinationStartTime = page.getByRole('button', {
  name: /^Destination start time:/,
});

try {
  await page.goto(`${base}/trip/new`);
  const addDestination = page.getByRole('button', {
    name: 'Add another destination',
  });
  await page.getByRole('heading', { name: 'Plan a new trip' }).waitFor();
  assert.equal(await addDestination.count(), 0);

  await page.goto(`${base + tripUrl}/list`);
  await page
    .getByRole('separator', {
      name: '16:40, destination changes to Taipei',
    })
    .waitFor();
  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit trip' }).click();
  const tripWithoutExperiment = page.getByRole('dialog', { name: 'Edit Trip' });
  await tripWithoutExperiment
    .getByRole('button', { name: 'Edit Taipei' })
    .waitFor();
  assert.equal(
    await tripWithoutExperiment
      .getByRole('button', {
        name: 'Add destination',
        exact: true,
      })
      .count(),
    0,
  );

  await page.goto(`${base}/account/edit`);
  const experimental = page.getByRole('switch', {
    name: 'Experimental features',
  });
  assert.equal(await experimental.getAttribute('aria-checked'), 'false');
  await experimental.click();
  await page.getByRole('button', { name: 'Save Preferences' }).click();
  await page.getByText('Trip preferences updated', { exact: true }).waitFor();
  assert.equal(user.experimentalFeatures, true);
  await page.goto(`${base}/trip/new`);
  assert.equal(await addDestination.isDisabled(), true);
  await page.getByRole('textbox').first().fill('Tokyo and Taipei');
  await select('Destination Region / Country', 'Japan');
  assert.equal(await addDestination.isDisabled(), true);
  await pickDate(
    page.getByRole('button', { name: /Trip start date:/i }),
    '2026-05-03',
  );
  await pickDate(
    page.getByRole('button', { name: /Trip end date:/i }),
    '2026-05-08',
  );
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByRole('heading', { name: 'Trip details' }).waitFor();
  await page.getByRole('button', { name: '← Back', exact: true }).click();
  assert.equal(await addDestination.isEnabled(), true);
  await addDestination.press('Enter');
  await page.getByRole('heading', { name: 'Destinations' }).waitFor();
  await page.getByRole('button', { name: 'Use one destination' }).click();
  await page.getByRole('heading', { name: 'Trip details' }).waitFor();
  await page.getByRole('button', { name: '← Back', exact: true }).click();
  await addDestination.click();
  await select(/^Region$/, 'Taiwan');
  await destinationName.fill('Taipei');
  await pickDate(destinationStartDate, '2026-05-06');
  await destinationStartTime.click();
  const hourList = page.getByRole('listbox', { name: 'Select hour' });
  const minuteList = page.getByRole('listbox', { name: 'Select minute' });
  for (const list of [hourList, minuteList]) {
    assert.ok(
      await list.evaluate((element) => {
        const option = element.querySelector('[role="option"]');
        return (
          element.scrollHeight > element.clientHeight &&
          element.clientHeight < option.getBoundingClientRect().height * 6
        );
      }),
    );
  }
  assert.ok(
    await minuteList.evaluate(
      (element) =>
        Math.abs(
          element.getBoundingClientRect().right -
            element.parentElement.getBoundingClientRect().right,
        ) <= 1,
    ),
  );
  await page.getByRole('option', { name: "15 o'clock" }).click();
  await page.getByRole('option', { name: '40 minutes' }).click();
  await shot('07-destination-time-picker.png', {
    x: 396,
    y: 340,
    width: 488,
    height: 505,
  });
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await shot('01-destination-editor.png');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await shot('02-wizard-destinations.png');
  await page.getByRole('button', { name: '← Back', exact: true }).click();
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByRole('button', { name: 'Edit Taipei' }).waitFor();
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByRole('button', { name: 'Create Trip' }).click();
  await page.waitForURL((url) => url.pathname.startsWith(tripUrl));
  assert.equal(submitted.destinations[0].name, 'Taipei');
  assert.equal(submitted.destinations[0].currency, 'TWD');
  assert.equal(submitted.destinations[0].startsAtMs, taipei.startsAtMs);

  await page.goto(`${base + tripUrl}/list`);
  await page.getByText('Late-night ramen').waitFor();
  await select('Display time zone', 'Asia/Taipei');
  await page
    .getByRole('button', { name: /23:?30.*Late-night ramen/ })
    .waitFor();
  const listChange = page.getByRole('separator', {
    name: '15:40, destination changes to Taipei',
  });
  await listChange.waitFor();
  const schedule = await listChange
    .or(
      page.getByRole('button', { name: /Flight to Taipei|Raohe Night Market/ }),
    )
    .allTextContents();
  assert.match(schedule[0], /Flight to Taipei/);
  assert.match(schedule[1], /15:40.*Taipei/);
  assert.match(schedule[2], /Raohe Night Market/);
  await page.getByRole('combobox', { name: 'Display time zone' }).click();
  await shot('03-list-time-zone.png');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 840 });
  const checkZoneFits = async () => {
    const trigger = page.getByRole('combobox', { name: 'Display time zone' });
    assert.equal(
      await trigger.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const hit = document.elementFromPoint(
          bounds.right - 2,
          bounds.top + bounds.height / 2,
        );
        return element.contains(hit);
      }),
      true,
    );
  };
  await checkZoneFits();

  await page.goto(`${base + tripUrl}/timetable`);
  await page.getByRole('combobox', { name: 'Display time zone' }).waitFor();
  await checkZoneFits();
  await page.setViewportSize({ width: 1280, height: 940 });
  assert.equal(
    await page
      .getByRole('combobox', { name: 'Display time zone' })
      .textContent(),
    'Asia/Taipei',
  );
  const timetableChange = page.getByRole('button', {
    name: /15:40.*→.*Taipei/,
  });
  await timetableChange.waitFor();
  await shot('04-timetable.png');

  const slot = Date.parse('2026-05-05T23:00:00+08:00');
  await page.locator(`[data-time-slot="${slot}"]`).scrollIntoViewIfNeeded();
  await page
    .locator(`[data-grid-cell][data-instant="${slot}"]`)
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'New activity' }).click();
  const newActivity = page.getByRole('dialog');
  await newActivity
    .getByRole('button', { name: /6 May 2026 00:00/ })
    .first()
    .waitFor();
  assert.equal(
    await newActivity.locator('[id="timeZoneStart"]').textContent(),
    'Asia/Tokyo',
  );
  await page.goto(`${base + tripUrl}/timetable`);

  const accommodationSlot = page.locator(
    `[data-grid-cell][data-instant="${slot}"]`,
  );
  await accommodationSlot.scrollIntoViewIfNeeded();
  await accommodationSlot.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'New accommodation' }).click();
  const newAccommodation = page.getByRole('dialog', {
    name: 'New Accommodation',
  });
  await newAccommodation
    .getByRole('button', {
      name: /Accommodation check in time:.*6 May 2026 15:00/,
    })
    .waitFor();
  assert.equal(
    await newAccommodation.locator('[id="timeZoneCheckIn"]').textContent(),
    'Asia/Tokyo',
  );
  await page.goto(`${base + tripUrl}/timetable`);

  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit trip' }).click();
  const editTripDialog = page.getByRole('dialog', { name: 'Edit Trip' });
  await editTripDialog.getByText(/^Trip start.*2026.*Asia\/Tokyo/).waitFor();
  await editTripDialog.getByText(/^Starts.*2026.*Asia\/Taipei/).waitFor();
  await editTripDialog
    .getByRole('button', { name: 'Edit trip details' })
    .press('Enter');
  assert.equal(
    await editTripDialog
      .getByRole('combobox', { name: /^First destination region/ })
      .evaluate((element) => document.activeElement === element),
    true,
  );

  await editTripDialog
    .getByRole('button', { name: 'Add destination', exact: true })
    .click();
  await select(/^Region$/, 'Japan');
  await destinationName.fill('Osaka');
  await pickDate(destinationStartDate, '2026-05-07');
  assert.equal(await destinationStartTime.textContent(), 'Start of day');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const editStops = editTripDialog.getByRole('button', {
    name: /^Edit (Taipei|Osaka)$/,
  });
  assert.equal(
    await editStops.first().getAttribute('aria-label'),
    'Edit Taipei',
  );
  await editTripDialog
    .getByRole('button', { name: 'Move Osaka earlier' })
    .press('Enter');
  assert.equal(
    await editStops.first().getAttribute('aria-label'),
    'Edit Osaka',
  );
  await editTripDialog
    .getByText('Destinations', { exact: true })
    .locator('..')
    .screenshot({
      path: path.join(output, '09-destination-reorder.png'),
      animations: 'disabled',
    });
  const editOsaka = editTripDialog.getByRole('button', { name: 'Edit Osaka' });
  await editOsaka.click();
  await pickDate(destinationStartDate, '2026-05-04');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  assert.equal(
    await editStops.first().getAttribute('aria-label'),
    'Edit Osaka',
  );
  await editOsaka.click();
  await page.getByRole('button', { name: 'Remove destination' }).click();

  await page.getByRole('button', { name: 'Edit Taipei' }).click();
  await select('Use arrival', /Flight to Taipei · Taipei Songshan/);
  assert.equal(await destinationStartTime.textContent(), '15:40');
  await destinationStartTime.scrollIntoViewIfNeeded();
  await page
    .getByRole('combobox', { name: 'Use arrival' })
    .locator('xpath=../../..')
    .screenshot({
      path: path.join(output, '06-use-arrival.png'),
      animations: 'disabled',
    });
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const editTaipei = page.getByRole('button', { name: 'Edit Taipei' });
  await editTaipei.press('Enter');
  await destinationStartDate.click();
  assert.ok(await page.locator('button[data-date="2026-05-01"]').isDisabled());
  assert.ok(await page.locator('button[data-date="2026-05-02"]').isEnabled());
  assert.ok(await page.locator('button[data-date="2026-05-09"]').isDisabled());
  await shot('08-destination-date-bounds.png', {
    x: 215,
    y: 448,
    width: 850,
    height: 470,
  });
  await page
    .getByRole('button', { name: 'Cancel', exact: true })
    .last()
    .click();
  await page.getByRole('button', { name: 'Done', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(tripUpdates.at(-1)?.destinations?.[0]?.startsAtTime, '15:40');

  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit trip' }).click();
  const tripEditor = page.getByRole('dialog', { name: 'Edit Trip' });
  await tripEditor
    .locator('input[name="title"]')
    .fill('Tokyo and Taipei itinerary');
  await tripEditor.getByRole('button', { name: 'Save', exact: true }).click();
  await tripEditor.waitFor({ state: 'hidden' });
  assert.equal(tripUpdates.at(-1)?.title, 'Tokyo and Taipei itinerary');
  assert.equal(Object.hasOwn(tripUpdates.at(-1), 'destinations'), false);
  assert.equal(trip.destinations[0].startsAtTime, '15:40');

  await page.getByRole('button', { name: 'Add at time' }).click();
  await select('Date', /7 May 2026/);
  await select('Item', 'New accommodation');
  await page.getByRole('button', { name: 'Continue' }).click();
  const stayEditor = page.getByRole('dialog', { name: 'New Accommodation' });
  assert.equal(
    await stayEditor
      .getByRole('combobox', { name: /Check in time zone/ })
      .textContent(),
    'Asia/Taipei',
  );
  assert.equal(
    await stayEditor
      .getByRole('combobox', { name: /Check out time zone/ })
      .textContent(),
    'Asia/Taipei',
  );

  await page.setViewportSize({ width: 390, height: 840 });
  await page.goto(`${base + tripUrl}/expenses`);
  await page.getByRole('button', { name: 'Add Expense' }).click();
  await pickDate(
    page.getByRole('button', { name: /Date incurred:/i }),
    '2026-05-07',
    12,
    30,
  );
  await page
    .getByRole('textbox', { name: /^Title/ })
    .fill('Lunch at Yongkang Street');
  assert.equal(
    await page.getByRole('combobox', { name: 'Currency' }).textContent(),
    'TWD',
  );
  assert.equal(
    await page.getByRole('combobox', { name: 'Time zone' }).textContent(),
    'Asia/Taipei',
  );
  await shot('05-mobile-expense.png');
  await page
    .getByRole('textbox', { name: 'Amount *', exact: true })
    .fill('180');
  await pickDate(
    page.getByRole('button', { name: /Date incurred:/i }),
    '2026-05-04',
    12,
    30,
  );
  assert.equal(
    await page.getByRole('combobox', { name: 'Currency' }).textContent(),
    'TWD',
  );
  assert.equal(
    await page.getByRole('combobox', { name: 'Time zone' }).textContent(),
    'Asia/Tokyo',
  );
  await page.getByRole('textbox', { name: 'Amount *', exact: true }).clear();
  await pickDate(
    page.getByRole('button', { name: /Date incurred:/i }),
    '2026-05-05',
    12,
    30,
  );
  assert.equal(
    await page.getByRole('combobox', { name: 'Currency' }).textContent(),
    'JPY',
  );
  await page.reload();
  await page.getByRole('button', { name: 'Add Expense' }).click();
  await pickDate(
    page.getByRole('button', { name: /Date incurred:/i }),
    '2026-05-06',
    16,
    0,
  );
  await page
    .getByRole('button', { name: /Date incurred: 6 May 2026 16:00/i })
    .waitFor();
  await page
    .getByRole('combobox', { name: 'Destination', exact: true })
    .waitFor();
  await page.getByRole('textbox', { name: /^Title/ }).fill('Taipei lunch');
  await page
    .getByRole('textbox', { name: 'Amount *', exact: true })
    .fill('100');
  await page.getByRole('button', { name: 'Add', exact: true }).press('Enter');
  const missingDestination = page.getByText(
    'Choose a destination for this time.',
  );
  await missingDestination.waitFor();
  const destination = page.getByRole('combobox', {
    name: 'Destination',
    exact: true,
  });
  assert.equal(
    await destination.evaluate((el) => document.activeElement === el),
    true,
  );
  assert.equal(await destination.getAttribute('aria-invalid'), 'true');
  assert.equal(
    await destination.getAttribute('aria-describedby'),
    await missingDestination.getAttribute('id'),
  );
  assert.equal(submittedExpenses.length, 0);
  await select('Destination', 'Taipei · Asia/Taipei');
  await select('Currency', 'TWD');
  await page.getByRole('button', { name: 'Add', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Add Expense' }).waitFor();
  assert.equal(submittedExpenses[0]?.currency, 'TWD');
  assert.equal(submittedExpenses[0]?.timeZoneIncurred, 'Asia/Taipei');

  const chicago = 'Chicago lakefront and surrounding neighborhoods';
  trip = {
    ...trip,
    title: 'New York and Chicago',
    region: 'US',
    currency: 'USD',
    timeZone: 'America/New_York',
    timestampStart: Date.parse('2026-11-01T00:00:00-04:00'),
    timestampEnd: Date.parse('2026-11-04T00:00:00-05:00'),
    activity: [],
    destinations: [
      {
        ...taipei,
        name: chicago,
        region: 'US',
        currency: 'USD',
        timeZone: 'America/Chicago',
        startsOn: '2026-11-02',
        startsAtTime: null,
        startsAtMs: Date.parse('2026-11-02T00:00:00-06:00'),
      },
      {
        ...taipei,
        id: '4db5d34c-7a38-4b95-883f-8dffc7832274',
        name: 'Milwaukee',
        region: 'US',
        currency: 'USD',
        timeZone: 'America/Chicago',
        startsOn: '2026-11-02',
        startsAtTime: '14:00',
        startsAtMs: Date.parse('2026-11-02T14:00:00-06:00'),
      },
    ],
  };
  await page.setViewportSize({ width: 320, height: 840 });
  await page.goto(`${base + tripUrl}/timetable`);
  await page.getByText('New York and Chicago', { exact: true }).waitFor();
  const narrowChange = page.getByRole('button', {
    name: /01:00.*Chicago.*1\+/,
  });
  await narrowChange.scrollIntoViewIfNeeded();
  const nameWidths = await narrowChange
    .getByText(chicago, { exact: true })
    .evaluate((name) => ({
      content: name.scrollWidth,
      visible: name.clientWidth,
    }));
  assert.ok(
    nameWidths.content > nameWidths.visible,
    JSON.stringify(nameWidths),
  );
  await narrowChange.press('Enter');
  const changeDetails = page.getByRole('dialog', {
    name: 'Destination changes',
  });
  await changeDetails
    .getByText(`01:00 → ${chicago}`, { exact: true })
    .waitFor();
  await changeDetails.getByText('15:00 → Milwaukee', { exact: true }).waitFor();
  await shot('10-timetable-destination-details.png', {
    x: 0,
    y: 0,
    width: 320,
    height: 310,
  });
  await page.keyboard.press('Escape');
  await changeDetails.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1280, height: 940 });
  await page.getByRole('button', { name: 'Add at time' }).press('Enter');
  const slotDialog = page.getByRole('dialog', { name: 'Add at time' });
  await slotDialog
    .getByRole('combobox', { name: 'Time (America/New_York)', exact: true })
    .press('Enter');
  const earlier = page.getByRole('option', { name: '01:30 (UTC-04:00)' });
  const later = page.getByRole('option', { name: '01:30 (UTC-05:00)' });
  await earlier.waitFor();
  await later.waitFor();
  await page.keyboard.press('Home');
  for (const label of [
    '00:30',
    '01:00 (UTC-04:00)',
    '01:30 (UTC-04:00)',
    '01:00 (UTC-05:00)',
    '01:30 (UTC-05:00)',
  ]) {
    await page.keyboard.press('ArrowDown');
    await page
      .getByRole('option', { name: label, exact: true })
      .and(page.locator('[data-highlighted]'))
      .waitFor();
  }
  await page.keyboard.press('Enter');
  await slotDialog.getByRole('button', { name: 'Continue' }).press('Enter');
  const lateActivity = page.getByRole('dialog', { name: 'New Activity' });
  await lateActivity
    .getByRole('combobox', { name: 'Start time zone', exact: true })
    .waitFor();
  await lateActivity
    .getByRole('combobox', { name: 'End time zone', exact: true })
    .waitFor();
  await lateActivity
    .getByRole('textbox', { name: /Activity name/i })
    .fill('After the clocks change');
  await lateActivity
    .getByRole('button', { name: 'Save', exact: true })
    .press('Enter');
  await lateActivity.waitFor({ state: 'hidden' });
  assert.equal(
    submittedActivities[0]?.timestampStart,
    Date.parse('2026-11-01T06:30:00Z'),
  );
  assert.deepEqual(errors, []);
  console.log(
    'Verified the experimental opt-in, wizard, timetable and list handoffs, narrow layout, expense defaults, and repeated time selection.',
  );
} finally {
  await browser.close();
}
