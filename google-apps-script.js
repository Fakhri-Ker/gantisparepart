const ACCOUNT_SHEET_NAME = 'AutoCare Accounts';
const DATA_SHEET_NAME = 'AutoCare Data';
const SESSION_SHEET_NAME = 'AutoCare Sessions';
const MAX_PAYLOAD_LENGTH = 45000;
const SESSION_LIFETIME_DAYS = 30;
const ACCOUNT_HEADERS = ['username', 'salt', 'passwordHash', 'createdAt'];
const DATA_HEADERS = ['username', 'updatedAt', 'data'];
const SESSION_HEADERS = ['username', 'tokenHash', 'expiresAt', 'createdAt'];

function doGet() {
  return jsonOutput({ ok: false, error: 'Use POST for account and sync requests.' });
}

function doPost(event) {
  let payload;
  try {
    payload = JSON.parse(event.postData.contents);
  } catch (error) {
    return jsonOutput({ ok: false, error: 'Request body must be valid JSON.' });
  }

  try {
    switch (payload.action) {
      case 'challenge':
        return getLoginChallenge(payload.username);
      case 'register':
        return registerAccount(payload.username, payload.salt, payload.passwordHash);
      case 'login':
        return loginAccount(payload.username, payload.passwordHash);
      case 'logout':
        return logoutAccount(payload.username, payload.token);
      case 'read':
        return readUserData(payload.username, payload.token);
      case 'write':
        return writeUserData(payload.username, payload.token, payload.data);
      default:
        return jsonOutput({ ok: false, error: 'Unsupported account action.' });
    }
  } catch (error) {
    console.error('Account request failed.', error);
    return jsonOutput({ ok: false, error: 'Unable to process account request.' });
  }
}

function getLoginChallenge(username) {
  const normalizedUsername = normalizeUsername(username);
  if (!normalizedUsername) return jsonOutput({ ok: true, exists: false, salt: null });
  const account = findAccountRow(getAccountsSheet(), normalizedUsername);
  return jsonOutput({
    ok: true,
    exists: Boolean(account),
    salt: account ? account.salt : null
  });
}

function registerAccount(username, salt, passwordHash) {
  const normalizedUsername = normalizeUsername(username);
  if (!normalizedUsername) return jsonOutput({ ok: false, error: 'Username must be 3-32 letters, numbers, dots, underscores, or hyphens.' });
  if (!/^[a-f0-9]{32}$/i.test(String(salt || ''))) {
    return jsonOutput({ ok: false, error: 'Password salt is invalid.' });
  }
  if (!/^[a-f0-9]{64}$/i.test(String(passwordHash || ''))) {
    return jsonOutput({ ok: false, error: 'Password hash is invalid.' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const accounts = getAccountsSheet();
    if (findAccountRow(accounts, normalizedUsername)) {
      return jsonOutput({ ok: false, error: 'Username is already registered.' });
    }
    accounts.appendRow([
      normalizedUsername,
      String(salt).toLowerCase(),
      String(passwordHash).toLowerCase(),
      new Date().toISOString()
    ]);
    return jsonOutput(issueSession(normalizedUsername));
  } finally {
    lock.releaseLock();
  }
}

function loginAccount(username, passwordHash) {
  const normalizedUsername = normalizeUsername(username);
  if (!normalizedUsername || !/^[a-f0-9]{64}$/i.test(String(passwordHash || ''))) {
    return jsonOutput({ ok: false, error: 'Username or password is incorrect.' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const account = findAccountRow(getAccountsSheet(), normalizedUsername);
    if (!account || !constantTimeEqual(passwordHash, account.passwordHash)) {
      return jsonOutput({ ok: false, error: 'Username or password is incorrect.' });
    }
    return jsonOutput(issueSession(normalizedUsername));
  } finally {
    lock.releaseLock();
  }
}

function issueSession(username) {
  const token = (Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const expiresAt = Date.now() + SESSION_LIFETIME_DAYS * 24 * 60 * 60 * 1000;
  getSessionsSheet().appendRow([
    username,
    tokenDigest(token),
    expiresAt,
    new Date().toISOString()
  ]);
  return { ok: true, token: token, expiresAt: expiresAt };
}

function logoutAccount(username, token) {
  const normalizedUsername = normalizeUsername(username);
  const session = findSessionRow(normalizedUsername, token);
  if (!session) return jsonOutput({ ok: true });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    getSessionsSheet().deleteRow(session.rowNumber);
    return jsonOutput({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function readUserData(username, token) {
  const normalizedUsername = normalizeUsername(username);
  if (!validateSession(normalizedUsername, token)) {
    return jsonOutput({ ok: false, error: 'Account session is invalid or expired. Sign in again.' });
  }

  const row = findDataRow(getDataSheet(), normalizedUsername);
  if (!row) return jsonOutput({ ok: true, exists: false, data: null });
  try {
    const data = JSON.parse(row.data);
    if (!isValidData(data)) {
      return jsonOutput({ ok: false, error: 'Stored data has an unsupported format.' });
    }
    return jsonOutput({ ok: true, exists: true, data: data });
  } catch (error) {
    return jsonOutput({ ok: false, error: 'Stored data could not be decoded.' });
  }
}

function writeUserData(username, token, data) {
  const normalizedUsername = normalizeUsername(username);
  if (!validateSession(normalizedUsername, token)) {
    return jsonOutput({ ok: false, error: 'Account session is invalid or expired. Sign in again.' });
  }
  if (!isValidData(data)) {
    return jsonOutput({ ok: false, error: 'Data must be an AutoCare Tracker schema version 1 object.' });
  }

  const encodedData = JSON.stringify(data);
  if (encodedData.length > MAX_PAYLOAD_LENGTH) {
    return jsonOutput({ ok: false, error: 'Data exceeds the 45,000 character sheet limit.' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getDataSheet();
    const row = findDataRow(sheet, normalizedUsername);
    const values = [normalizedUsername, new Date().toISOString(), encodedData];
    if (row) sheet.getRange(row.rowNumber, 1, 1, DATA_HEADERS.length).setValues([values]);
    else sheet.appendRow(values);
    return jsonOutput({ ok: true, updatedAt: values[1] });
  } finally {
    lock.releaseLock();
  }
}

function normalizeUsername(username) {
  const value = String(username || '').trim().toLowerCase();
  return /^[a-z0-9._-]{3,32}$/.test(value) ? value : '';
}

function validateSession(username, token) {
  if (!username || typeof token !== 'string' || token.length < 20) return false;
  const session = findSessionRow(username, token);
  return Boolean(session && Number(session.expiresAt) > Date.now());
}

function findSessionRow(username, token) {
  if (!username || typeof token !== 'string' || token.length < 20) return null;
  const sheet = getSessionsSheet();
  const tokenHash = tokenDigest(token);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const match = sheet.getRange(2, 2, lastRow - 1, 1)
    .createTextFinder(tokenHash)
    .matchEntireCell(true)
    .findNext();
  if (!match) return null;
  const rowNumber = match.getRow();
  const values = sheet.getRange(rowNumber, 1, 1, SESSION_HEADERS.length).getValues()[0];
  if (String(values[0]) !== username) return null;
  return {
    rowNumber: rowNumber,
    expiresAt: Number(values[2]) || 0
  };
}

function findAccountRow(sheet, username) {
  const rowNumber = findRowNumber(sheet, 1, username);
  if (!rowNumber) return null;
  const values = sheet.getRange(rowNumber, 1, 1, ACCOUNT_HEADERS.length).getValues()[0];
  return {
    rowNumber: rowNumber,
    salt: String(values[1] || ''),
    passwordHash: String(values[2] || '')
  };
}

function findDataRow(sheet, username) {
  const rowNumber = findRowNumber(sheet, 1, username);
  if (!rowNumber) return null;
  const values = sheet.getRange(rowNumber, 1, 1, DATA_HEADERS.length).getValues()[0];
  return {
    rowNumber: rowNumber,
    data: String(values[2] || '')
  };
}

function findRowNumber(sheet, column, value) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const match = sheet.getRange(2, column, lastRow - 1, 1)
    .createTextFinder(value)
    .matchEntireCell(true)
    .findNext();
  return match ? match.getRow() : 0;
}

function tokenDigest(token) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(token),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64Encode(digest);
}

function constantTimeEqual(left, right) {
  const first = String(left || '').toLowerCase();
  const second = String(right || '').toLowerCase();
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    difference |= first.charCodeAt(index) ^ second.charCodeAt(index);
  }
  return difference === 0;
}

function isValidData(data) {
  const validTypes = ['motor-matic', 'motor-manual', 'mobil', 'lainnya'];
  return Boolean(
    data &&
    data.schemaVersion === 1 &&
    Array.isArray(data.vehicles) &&
    data.vehicles.every(function (vehicle) {
      return Boolean(
        vehicle &&
        typeof vehicle.id === 'string' &&
        typeof vehicle.name === 'string' &&
        validTypes.indexOf(vehicle.type) !== -1 &&
        Number.isSafeInteger(Number(vehicle.odometer)) &&
        Number(vehicle.odometer) >= 0 &&
        Array.isArray(vehicle.parts) &&
        Array.isArray(vehicle.history)
      );
    })
  );
}

function getAccountsSheet() {
  return getOrCreateSheet(ACCOUNT_SHEET_NAME, ACCOUNT_HEADERS);
}

function getDataSheet() {
  return getOrCreateSheet(DATA_SHEET_NAME, DATA_HEADERS);
}

function getSessionsSheet() {
  return getOrCreateSheet(SESSION_SHEET_NAME, SESSION_HEADERS);
}

function getOrCreateSheet(name, headers) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('Bind this script to a Google Spreadsheet.');
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonOutput(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
