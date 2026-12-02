function nimbleLootReadCurrencyValue(actor, key) {
  const value = actor?.system?.currency?.[key];
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function nimbleLootActorHasCurrency(actor) {
  return NIMBLE_LOOT_CURRENCY_KEYS.every((key) => nimbleLootReadCurrencyValue(actor, key) !== null);
}

function nimbleLootGetCurrency(actor) {
  return {
    gp: nimbleLootReadCurrencyValue(actor, "gp") ?? 0,
    sp: nimbleLootReadCurrencyValue(actor, "sp") ?? 0,
    cp: nimbleLootReadCurrencyValue(actor, "cp") ?? 0
  };
}

function nimbleLootNormalizeCurrency(currency) {
  return {
    gp: nimbleLootClampInteger(currency?.gp, 0, 0),
    sp: nimbleLootClampInteger(currency?.sp, 0, 0),
    cp: nimbleLootClampInteger(currency?.cp, 0, 0)
  };
}

function nimbleLootIsCurrencyEmpty(currency) {
  const normalized = nimbleLootNormalizeCurrency(currency);
  return normalized.gp <= 0 && normalized.sp <= 0 && normalized.cp <= 0;
}

function nimbleLootGetLootCurrency(tokenOrData) {
  const data = tokenOrData?.state ? tokenOrData : nimbleLootGetData(tokenOrData);
  return nimbleLootNormalizeCurrency(data?.state?.currency ?? {});
}

async function nimbleLootSetLootCurrency(tokenOrDocument, currency) {
  const normalized = nimbleLootNormalizeCurrency(currency);
  await nimbleLootUpdateState(tokenOrDocument, { currency: normalized });
  return normalized;
}

function nimbleLootHasLootCurrency(tokenOrData, requested) {
  const current = nimbleLootGetLootCurrency(tokenOrData);
  const normalized = nimbleLootNormalizeCurrency(requested);
  return current.gp >= normalized.gp && current.sp >= normalized.sp && current.cp >= normalized.cp;
}

async function nimbleLootSubtractLootCurrency(tokenOrDocument, currency) {
  const current = nimbleLootGetLootCurrency(tokenOrDocument);
  const subtract = nimbleLootNormalizeCurrency(currency);
  if (!nimbleLootHasLootCurrency(tokenOrDocument, subtract)) {
    throw new Error("This loot pile does not have enough currency.");
  }
  const next = {
    gp: current.gp - subtract.gp,
    sp: current.sp - subtract.sp,
    cp: current.cp - subtract.cp
  };
  return nimbleLootSetLootCurrency(tokenOrDocument, next);
}

function nimbleLootHasCurrency(actor, requested) {
  if (!nimbleLootActorHasCurrency(actor)) return false;
  const current = nimbleLootGetCurrency(actor);
  const normalized = nimbleLootNormalizeCurrency(requested);
  return current.gp >= normalized.gp && current.sp >= normalized.sp && current.cp >= normalized.cp;
}

function nimbleLootAssertCanReceiveCurrency(actor) {
  if (!nimbleLootActorHasCurrency(actor)) {
    throw new Error(`${actor?.name ?? "Actor"} does not expose valid numeric GP/SP/CP currency fields. Nimble 0.11+ is required.`);
  }
}

function nimbleLootCurrencyUpdatePayload(currency, actor) {
  nimbleLootAssertCanReceiveCurrency(actor);
  const payload = {};
  for (const key of NIMBLE_LOOT_CURRENCY_KEYS) {
    if (!Number.isSafeInteger(currency?.[key]) || currency[key] < 0) throw new Error(`Invalid ${key.toUpperCase()} balance.`);
    payload[NIMBLE_LOOT_CURRENCY_PATHS[key]] = currency[key];
  }
  return payload;
}

async function nimbleLootPersistActorCurrency(actor, expected) {
  await actor.update(nimbleLootCurrencyUpdatePayload(expected, actor));
  const after = nimbleLootGetCurrency(actor);
  if (!nimbleLootActorHasCurrency(actor) || NIMBLE_LOOT_CURRENCY_KEYS.some((key) => after[key] !== expected[key])) {
    throw new Error(`Currency update did not persist on ${actor.name}. Expected ${nimbleLootFormatCurrency(expected)}, found ${nimbleLootFormatCurrency(after)}.`);
  }
  return after;
}

async function nimbleLootAddCurrency(actor, currency) {
  nimbleLootAssertCanReceiveCurrency(actor);
  const current = nimbleLootGetCurrency(actor);
  const add = nimbleLootNormalizeCurrency(currency);
  return nimbleLootPersistActorCurrency(actor, {
    gp: current.gp + add.gp,
    sp: current.sp + add.sp,
    cp: current.cp + add.cp
  });
}

async function nimbleLootSubtractCurrency(actor, currency) {
  nimbleLootAssertCanReceiveCurrency(actor);
  const current = nimbleLootGetCurrency(actor);
  const subtract = nimbleLootNormalizeCurrency(currency);
  if (!nimbleLootHasCurrency(actor, subtract)) throw new Error(`${actor.name} does not have enough currency.`);
  return nimbleLootPersistActorCurrency(actor, {
    gp: current.gp - subtract.gp,
    sp: current.sp - subtract.sp,
    cp: current.cp - subtract.cp
  });
}

async function nimbleLootSetCurrency(actor, currency) {
  return nimbleLootPersistActorCurrency(actor, nimbleLootNormalizeCurrency(currency));
}
