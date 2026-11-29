Warning: truncated output (original token count: 160765)
Total output lines: 10551

import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "./supabaseClient";
import { useRef } from "react";
import { AppearanceAdminPanel, ChristmasBackdrop, ChristmasEventAdminPanel, ChristmasPublicPage, DEFAULT_APPEARANCE } from "./christmas";
import "./christmas.css";

const POINTS_SYSTEM = [30, 25, 22, 20, 18, 16, 14, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const F2_SEASONS_3_AND_4_POINTS_SYSTEM = [20, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const DEFAULT_SEASON_OPTIONS = Array.from({ length: 18 }, (_, index) => ({ id: `S${index + 1}`, name: `Saison ${index + 1}`, sortOrder: index + 1 }));
let runtimeSeasonOptions = DEFAULT_SEASON_OPTIONS;
const CATEGORY_OPTIONS = [
  { id: "F1", name: "F1", color: "#7c3aed" },
  { id: "F2", name: "F2", color: "#dc2626" },
  { id: "F3", name: "F3", color: "#f97316" },
  { id: "FE", name: "FE", color: "#16a34a" },
];
const ALL_CATEGORY_IDS = CATEGORY_OPTIONS.map((category) => category.id);
const ADMIN_PERMISSIONS_OWNER_EMAIL = "kolti@urtt.fr";
const PLAYER_PROFILE_COLUMNS = "id,pseudo,discord_name,card_pack_stock,created_at,last_seen_at";

function getPlayerProfileColumns(includeCollection = false) {
  return includeCollection ? `${PLAYER_PROFILE_COLUMNS},card_collection` : PLAYER_PROFILE_COLUMNS;
}

async function invalidateRaceResultsCache() {
  if (import.meta.env.DEV) return true;

  const { data, error } = await supabase.auth.getSession();
  const accessToken = data?.session?.access_token;
  if (error || !accessToken) return false;

  try {
    const response = await fetch("/api/invalidate-race-results", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return response.ok;
  } catch (cacheError) {
    console.error("Impossible de rafraichir le cache des resultats:", cacheError);
    return false;
  }
}

const PLAYER_SESSION_STORAGE_KEY = "urtt-player-session-id";
const EASTER_EGG_STORAGE_KEY = "urtt-unlocked-easter-eggs";
const PUBLIC_THEME_STORAGE_KEY = "urtt-public-theme";
const PUBLIC_PAGE_STORAGE_KEY = "urtt-public-page";
const CARD_GENERATION_STORAGE_KEY = "urtt-season-card-generations";
const CARD_COLLECTION_STORAGE_KEY = "urtt-card-collection-v4";
const CARD_COLLECTION_OWNER_STORAGE_KEY = "urtt-card-collection-owner-v1";
const CARD_COLLECTION_RECOVERY_STORAGE_KEY = "urtt-card-collection-recovery-v1";
const CARD_PACK_STOCK_STORAGE_KEY = "urtt-card-pack-stock-v4";
const CARD_TEST_SEASON_ID = "S1";
const CARD_COLLECTION_CATEGORY_ID = "F1";
const CARD_COLLECTION_CATEGORY_IDS = ["F1", "FE"];
const CARD_COLLECTION_EVENT_IDS = ["LEMANS24", "INDY300"];
const CARD_COLLECTION_SPECIAL_CATEGORY_ID = "SPECIAL";
const CARD_COLLECTION_SEASON_IDS = Array.from({ length: 18 }, (_, index) => `S${index + 1}`);
const CARD_PACK_MAX_STOCK = 10;
const CARD_PACK_PURCHASE_PRICE = 250;
const CARD_PACK_LEGENDARY_PRICE = 10_000;
const CARD_PACK_LEGENDARY_SL_CHANCE = 0.02;
const CARD_PACK_LEGENDARY_DROP_CHANCE = 1 / 1_000_000;
const CARD_PACK_SHOP_OPTIONS = [
  { id: "urtt", name: "Pack URTT TCG", description: "5 cartes de la collection URTT actuelle.", image: "/card-pack-urtt.png", price: CARD_PACK_PURCHASE_PRICE, available: true, packType: "standard" },
  { id: "legendary", name: "Pack Légendaire", description: "5 cartes L garanties.", image: "/card-pack-urtt.png", price: CARD_PACK_LEGENDARY_PRICE, available: true, packType: "legendary" },
];
const CARD_PACK_REGEN_MS = 2 * 60 * 60 * 1000;
const CARD_PACK_TIME_ZONE = "Europe/Paris";
const CARD_PACK_RESET_VERSION = "2026-10-03-paris-midnight-reset";
const LEGACY_MARKET_DEFAULT_DURATION_MS = 24 * 60 * 60 * 1000;
const CARD_BURN_VALUES = { C: 5, PC: 10, R: 25, SR: 75, UR: 260, L: 1000 };
const TCG_MARKET_ALLOWED_PSEUDOS = ["Compte Test", "Test2", "Kolti"];
const CARD_LAB_ALLOWED_PLAYER_PSEUDOS = ["kolti"];
const DEFAULT_CARD_LAB_SETTINGS = { seasonId: CARD_TEST_SEASON_ID, allowedPseudos: CARD_LAB_ALLOWED_PLAYER_PSEUDOS };
const EMPTY_SPECIAL_CARD_FORM = { name: "", label: "Carte spéciale", rarityId: "C", image: "", color: "#cc00ff" };
const DRIVER_NUMBER_LABEL = "N\u00b0";
const RETIRED_LABEL = "Retrait\u00e9";
const RETIRED_DRIVER_LOGO = "/retired-driver.png";
const ADMIN_PAGE_OPTIONS = [
  { id: "dashboard", icon: "🏠", label: "Dashboard" },
  { id: "kolti", icon: "😈", label: "T'es NUL KOLTI" },
  { id: "supabase", icon: "🗄️", label: "Supabase" },
  { id: "search", icon: "🔎", label: "Recherche" },
  { id: "titles", icon: "👑", label: "Titres" },
  { id: "drivers", icon: "👥", label: "Pilotes" },
  { id: "championship-stats", icon: "📊", label: "Stats championnats" },
  { id: "card-generation", icon: "🃏", label: "Cartes" },
  { id: "teams", icon: "🏎️", label: "Écuries" },
  { id: "races", icon: "🏁", label: "Courses" },
  { id: "planning", icon: "⏱️", label: "Planning" },
  { id: "editions", icon: "🏁", label: "Hors Saison" },
  { id: "offseason-lemans", icon: "🔷", label: "2,4h du Mans" },
  { id: "offseason-indy", icon: "🟡", label: "Indy 300" },
  { id: "development", icon: "📈", label: "Développement" },
  { id: "channel-points", icon: "💠", label: "Points Twitch" },
  { id: "player-accounts", icon: "👤", label: "Comptes" },
  { id: "feedback-requests", icon: "📝", label: "Demandes" },
  { id: "easter-egg-admin", icon: "📖", label: "Easter eggs" },
  { id: "results", icon: "🏆", label: "Résultats" },
  { id: "race-awards", icon: "⚡", label: "Poles / MT" },
  { id: "permissions", icon: "🔐", label: "Permissions" },
  { id: "settings", icon: "⚙️", label: "Réglages" },
  { id: "christmas-event", icon: "🎄", label: "Christmas 2026" },
  { id: "appearance", icon: "🎨", label: "Apparence du site" },
];
const ADMIN_PAGE_GROUPS = [
  { id: "overview", label: "Vue générale", icon: "🏠", pages: ["dashboard", "supabase", "search"] },
  { id: "management", label: "Gestion P & C", icon: "🏎️", pages: ["titles", "drivers", "teams", "development"] },
  { id: "calendar", label: "Gestion Calendrier", icon: "📅", pages: ["races", "planning", "editions", "offseason-lemans", "offseason-indy", "results"] },
  { id: "stats", label: "Statistique", icon: "📊", pages: ["race-awards", "championship-stats"] },
  { id: "fun", label: "Hors URTT / Fun", icon: "🎮", pages: ["card-generation", "channel-points", "easter-egg-admin"] },
  { id: "administration", label: "Administration", icon: "🔐", pages: ["player-accounts", "feedback-requests", "permissions", "settings", "christmas-event", "appearance", "kolti"] },
];
const ALL_ADMIN_PAGE_IDS = ADMIN_PAGE_OPTIONS.map((page) => page.id);
const defaultAdminPermissions = { role: "owner", allowedCategories: ALL_CATEGORY_IDS, allowedPages: ALL_ADMIN_PAGE_IDS };
const PUBLIC_PAGE_OPTIONS = [
  { id: "home", label: "Accueil" },
  { id: "standings", label: "Classements" },
  { id: "drivers", label: "Stats pilotes" },
  { id: "teams", label: "Stats écuries" },
  { id: "seasons", label: "Calendrier" },
  { id: "editions", label: "Hors Saison" },
  { id: "lemans24", label: "2,4h du Mans" },
  { id: "indy300", label: "Indy 300" },
  { id: "development", label: "Développement" },
  { id: "easter-eggs", label: "Livre secret" },
  { id: "tgc-packs", label: "Packs" },
  { id: "tgc-collection", label: "Collection" },
  { id: "tgc-pokedex", label: "Catalogue" },
  { id: "christmas-2026", label: "Christmas 2026" },
  { id: "other-championships", label: "À venir" },
];
const PUBLIC_NAV_GROUPS = [
  { id: "championship", label: "Championnat", pages: ["standings", "seasons", "drivers", "teams", "development"] },
  { id: "offseason", label: "Hors-Saison", pages: ["lemans24", "indy300"] },
  { id: "tgc", label: "URTT TCG", pages: ["tgc-packs", "tgc-collection", "tgc-pokedex"] },
  { id: "other", label: "Autre championnat", pages: ["other-championships"] },
  { id: "community", label: "Communautaire", pages: ["easter-eggs"] },
  { id: "christmas", label: "Christmas 2026", pages: ["christmas-2026"] },
];
const EASTER_EGG_BOOK = [
  { id: "kolti-s7", title: "Célébration annulée", hint: "Saison 7 · Classements · Kolti", unlockedText: "Kolti S7 : les confettis commencent, puis la célébration remonte et disparaît." },
  { id: "kolti-s14", title: "Si proche", hint: "Saison 14 · Classements · Kolti", unlockedText: "Kolti S14 : le trophée arrive, tremble, puis s'échappe dans la dernière course." },
  { id: "thibaut-s12", title: "Pole to DNF", hint: "Saison 12 · Classements · Thibaut", unlockedText: "Thibaut S12 Monaco : POLE TO DNF, flash rouge et explosion finale." },
  { id: "urtt-stats-title", title: "Champion Mode", hint: "Texte URTT-Stats", unlockedText: "Le titre du site active le CHAMPION MODE après une séquence cachée." },
  { id: "etienne-f2-papy", title: "Papy de la F2", hint: "F2 · Stats pilotes · Etienne", unlockedText: "Etienne F2 : après 12 saisons en Formule 2, le papy quitte son nid." },
  { id: "noah-legend", title: "Légende de l'URTT", hint: "Stats pilotes · Noah", unlockedText: "Noah : Légende de l'URTT." },
];
const DEFAULT_PUBLIC_PAGE_VISIBILITY = Object.fromEntries(PUBLIC_PAGE_OPTIONS.map((page) => [page.id, true]));
const SPECIAL_EVENT_OPTIONS = [
  { id: "LEMANS24", name: "2,4H du Mans", color: "#006ee6" },
  { id: "INDY300", name: "Indy 300", color: "#ffff00" },
];
const CARD_RARITY_PRESETS = [
  { id: "C", name: "Commune", weight: 50, color: "#979797", minScore: 55, maxScore: 69 },
  { id: "PC", name: "Peu commune", weight: 36, color: "#3fde00", minScore: 60, maxScore: 73 },
  { id: "R", name: "Rare", weight: 27, color: "#fa7100", minScore: 65, maxScore: 78 },
  { id: "SR", name: "Super rare", weight: 14, color: "#ee0000", minScore: 74, maxScore: 86 },
  { id: "UR", name: "Ultra rare", weight: 7, color: "#cc00ff", minScore: 82, maxScore: 93 },
  { id: "L", name: "Légendaire", weight: 2, color: "#f8c72f", minScore: 90, maxScore: 99 },
  { id: "SL", name: "Spéciale légendaire", weight: 0.68, color: "#f8fafc", minScore: 99, maxScore: 100 },
];
const CARD_SL_GRADIENT = "linear-gradient(135deg, #cc00ff 0%, #7c3aed 38%, #f8c72f 100%)";
const CARD_SL_COLOR = "#f8c72f";
const CARD_XMAS_RARITY = { id: "XMAS", name: "Christmas", color: "#e4c66f", weight: 0 };
const CARD_COLLECTION_VISIBLE_RARITIES = [...CARD_RARITY_PRESETS.filter((rarity) => rarity.id !== "SL"), CARD_XMAS_RARITY];
const CARD_SPECIAL_PRESETS = [
  { id: "fiareku", name: "FIAREKU", rarityId: "C", image: "/fiareku.png", color: "#cc00ff" },
  { id: "arekcoins", name: "AREKCOINS", rarityId: "SR", image: "/arekcoins.png", color: "#f8c72f" },
  { id: "areku", name: "AREKU", rarityId: "SL", image: "/areku-special.png", color: "#cc00ff" },
  { id: "urtt-christmas-2026", name: "URTT Christmas 2026", label: "Christmas Edition 2026", rarityId: "XMAS", image: "/christmas-2026-card.svg", color: "#1f7a48", eventId: "URTT_CHRISTMAS_2026" },
];
const OBSOLETE_TCG_DEMO_CARD_IDS = ["lab-alain", "lab-augustin", "lab-kolti", "lab-lorden", "lab-noah", "lab-etienne", "lab-cahouet", "lab-maxelier"];
const CARD_RARITY_ORDER = Object.fromEntries([...CARD_RARITY_PRESETS.slice(0, -1), CARD_XMAS_RARITY, CARD_RARITY_PRESETS.at(-1)].map((rarity, index) => [rarity.id, index]));

function getPublicPageIcon(pageId) {
  return {
    home: "⌂",
    standings: "≡",
    drivers: "👥",
    teams: "🏎",
    seasons: "🏁",
    editions: "◆",
    lemans24: "◇",
    indy300: "◉",
    development: "↗",
    "easter-eggs": "□",
    "tgc-packs": "◈",
    "tgc-collection": "▣",
    "tgc-pokedex": "◇",
    "christmas-2026": "🎄",
    "other-championships": "+",
  }[pageId] || "•";
}

function getInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  const initials = parts.length > 1 ? parts.map((part) => part[0]).join("") : String(name).slice(0, 2);
  return initials.toUpperCase() || "UR";
}

function getCardPackParisParts(now = Date.now()) {
  const formatter = new Intl.DateTimeFormat("fr-FR", {
    timeZone: CARD_PACK_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(new Date(now)).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function getCardPackTimeZoneOffsetMs(timestamp) {
  const parts = getCardPackParisParts(timestamp);
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - timestamp;
}

function getCardPackDayKey(now = Date.now()) {
  const parts = getCardPackParisParts(now);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function getCardPackDayStartMs(now = Date.now()) {
  const parts = getCardPackParisParts(now);
  const utcGuess = Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0);
  return utcGuess - getCardPackTimeZoneOffsetMs(utcGuess);
}

function getDailyGeneratedCardPacks(now = Date.now()) {
  const parts = getCardPackParisParts(now);
  const elapsedMs = ((parts.hour * 60 + parts.minute) * 60 + parts.second) * 1000;
  return Math.min(CARD_PACK_MAX_STOCK, Math.floor(elapsedMs / CARD_PACK_REGEN_MS));
}

function getEmptyCardPackStock(now = Date.now()) {
  const dayStart = getCardPackDayStartMs(now);
  const generatedToday = getDailyGeneratedCardPacks(now);
  return {
    packs: generatedToday,
    updatedAt: dayStart + generatedToday * CARD_PACK_REGEN_MS,
    generatedToday,
    dayKey: getCardPackDayKey(now),
    resetVersion: CARD_PACK_RESET_VERSION,
    stockSyncedAt: 0,
    arekcoins: 0,
    purchasedPacks: 0,
    purchasedLegendaryPacks: 0,
    giftedPacks: 0,
    marketListings: [],
    marketSales: [],
  };
}

function normalizeCardMarketListings(value) {
  const rows = Array.isArray(value) ? value : [];
  return rows
    .map((listing) => {
      if (!listing || typeof listing !== "object" || !listing.card) return null;
      const minBid = Math.max(1, Math.floor(Number(listing.minBid) || 1));
      const currentBid = Math.max(0, Math.floor(Number(listing.currentBid) || 0));
      const createdAt = Math.max(0, Number(listing.createdAt) || Date.now());
      const endsAt = Math.max(createdAt, Number(listing.endsAt) || createdAt + LEGACY_MARKET_DEFAULT_DURATION_MS);
      return {
        id: String(listing.id || `auction-${createdAt}-${Math.random().toString(16).slice(2)}`),
        sellerId: String(listing.sellerId || ""),
        sellerPseudo: String(listing.sellerPseudo || "Vendeur"),
        card: listing.card,
        minBid,
        currentBid,
        currentBidderId: listing.currentBidderId ? String(listing.currentBidderId) : "",
        currentBidderPseudo: String(listing.currentBidderPseudo || ""),
        bidHistory: normalizeCardBidHistory(listing.bidHistory),
        createdAt,
        endsAt,
        status: listing.status === "CLOSED" ? "CLOSED" : "OPEN",
      };
    })
    .filter(Boolean);
}

function normalizeCardBidHistory(value) {
  const rows = Array.isArray(value) ? value : [];
  return rows
    .map((bid) => ({
      playerId: bid?.playerId ? String(bid.playerId) : "",
      pseudo: String(bid?.pseudo || "Acheteur"),
      amount: Math.max(0, Math.floor(Number(bid?.amount) || 0)),
      createdAt: Math.max(0, Number(bid?.createdAt) || Date.now()),
    }))
    .filter((bid) => bid.amount > 0)
    .sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
}

function normalizeCardMarketSales(value) {
  const rows = Array.isArray(value) ? value : [];
  return rows
    .map((sale) => {
      if (!sale || typeof sale !== "object" || !sale.card) return null;
      return {
        id: String(sale.id || `sale-${Date.now()}-${Math.random().toString(16).slice(2)}`),
        cardKey: String(sale.cardKey || getCollectionGroupKey(sale.card)),
        card: sale.card,
        sellerId: sale.sellerId ? String(sale.sellerId) : "",
        sellerPseudo: String(sale.sellerPseudo || "Vendeur"),
        buyerId: sale.buyerId ? String(sale.buyerId) : "",
        buyerPseudo: String(sale.buyerPseudo || ""),
        price: Math.max(0, Math.floor(Number(sale.price) || 0)),
        soldAt: Math.max(0, Number(sale.soldAt) || Date.now()),
      };
    })
    .filter(Boolean)
    .sort((a, b) => Number(b.soldAt) - Number(a.soldAt));
}

function getCardWalletFields(source = {}) {
  return {
    arekcoins: Math.max(0, Math.floor(Number(source?.arekcoins) || 0)),
    purchasedPacks: Math.max(0, Math.floor(Number(source?.purchasedPacks) || 0)),
    purchasedLegendaryPacks: Math.max(0, Math.floor(Number(source?.purchasedLegendaryPacks) || 0)),
    giftedPacks: Math.max(0, Math.floor(Number(source?.giftedPacks) || 0)),
    marketListings: normalizeCardMarketListings(source?.marketListings),
    marketSales: normalizeCardMarketSales(source?.marketSales),
  };
}

function normalizeCardPackStock(source, now = Date.now()) {
  const dayKey = getCardPackDayKey(now);
  const dayStart = getCardPackDayStartMs(now);
  const generatedToday = getDailyGeneratedCardPacks(now);
  if (!source || typeof source !== "object") return getEmptyCardPackStock(now);
  if (source?.resetVersion !== CARD_PACK_RESET_VERSION) return getEmptyCardPackStock(now);
  const walletFields = getCardWalletFields(source);
  const cardCollectionResetAt = Math.max(0, Number(source?.cardCollectionResetAt) || 0);
  const stockSyncedAt = Math.max(0, Number(source?.stockSyncedAt) || 0);
  if (source?.dayKey !== dayKey) {
    return {
      packs: generatedToday,
      updatedAt: dayStart + generatedToday * CARD_PACK_REGEN_MS,
      generatedToday,
      dayKey,
      resetVersion: CARD_PACK_RESET_VERSION,
      cardCollectionResetAt,
      stockSyncedAt,
      ...walletFields,
    };
  }
  const sourcePacks = Number(source?.packs);
  const sourceUpdatedAt = Number(source?.updatedAt);
  const sourceGeneratedToday = Number(source?.generatedToday);
  let packs = Number.isFinite(sourcePacks) ? Math.max(0, Math.min(CARD_PACK_MAX_STOCK, Math.floor(sourcePacks))) : generatedToday;
  const inferredGeneratedToday = Number.isFinite(sourceUpdatedAt) && sourceUpdatedAt >= dayStart
    ? Math.max(0, Math.min(CARD_PACK_MAX_STOCK, Math.floor((sourceUpdatedAt - dayStart) / CARD_PACK_REGEN_MS)))
    : generatedToday;
  const previousGeneratedToday = Number.isFinite(sourceGeneratedToday)
    ? Math.max(0, Math.min(CARD_PACK_MAX_STOCK, Math.floor(sourceGeneratedToday)))
    : inferredGeneratedToday;
  const gained = Math.max(0, generatedToday - previousGeneratedToday);
  if (gained > 0) {
    packs = Math.min(CARD_PACK_MAX_STOCK, packs + gained);
  }
  return { packs, updatedAt: dayStart + generatedToday * CARD_PACK_REGEN_MS, generatedToday, dayKey, resetVersion: CARD_PACK_RESET_VERSION, cardCollectionResetAt, stockSyncedAt, ...walletFields };
}

function getAvailableCardPackCount(stock = {}) {
  return Math.max(0, Math.floor(Number(stock?.packs) || 0))
    + Math.max(0, Math.floor(Number(stock?.purchasedPacks) || 0))
    + Math.max(0, Math.floor(Number(stock?.purchasedLegendaryPacks) || 0))
    + Math.max(0, Math.floor(Number(stock?.giftedPacks) || 0));
}

function addCardPacksToStock(stock, amount = 0, now = Date.now()) {
  const normalized = normalizeCardPackStock(stock, now);
  const safeAmount = Math.max(0, Math.floor(Number(amount) || 0));
  return {
    ...normalized,
    giftedPacks: Math.min(Number.MAX_SAFE_INTEGER, normalized.giftedPacks + safeAmount),
    stockSyncedAt: now,
  };
}

function getFreshestCardPackStock(primary, fallback) {
  const primaryStock = primary ? normalizeCardPackStock(primary) : null;
  const fallbackStock = fallback ? normalizeCardPackStock(fallback) : null;
  if (!primaryStock) return fallbackStock || getEmptyCardPackStock();
  if (!fallbackStock) return primaryStock;
  return (Number(fallbackStock.stockSyncedAt) || 0) > (Number(primaryStock.stockSyncedAt) || 0) ? fallbackStock : primaryStock;
}

function readStoredCardPackStock(accountId = "") {
  if (typeof window === "undefined") return getEmptyCardPackStock();
  try {
    const safeAccountId = String(accountId || "");
    const scopedKey = safeAccountId ? `${CARD_PACK_STOCK_STORAGE_KEY}:${safeAccountId}` : CARD_PACK_STOCK_STORAGE_KEY;
    let rawStock = window.localStorage.getItem(scopedKey);
    if (safeAccountId && !rawStock) {
      const cachedOwnerId = window.localStorage.getItem(CARD_COLLECTION_OWNER_STORAGE_KEY) || "";
      const sessionId = window.localStorage.getItem(PLAYER_SESSION_STORAGE_KEY) || "";
      if (cachedOwnerId === safeAccountId || (!cachedOwnerId && sessionId === safeAccountId)) {
        rawStock = window.localStorage.getItem(CARD_PACK_STOCK_STORAGE_KEY);
        if (rawStock) window.localStorage.setItem(scopedKey, rawStock);
      }
    }
    return rawStock ? normalizeCardPackStock(JSON.parse(rawStock)) : getEmptyCardPackStock();
  } catch {
    return getEmptyCardPackStock();
  }
}

function writeStoredCardPackStock(stock, accountId = "") {
  if (typeof window === "undefined") return;
  const safeAccountId = String(accountId || "");
  const storageKey = safeAccountId ? `${CARD_PACK_STOCK_STORAGE_KEY}:${safeAccountId}` : CARD_PACK_STOCK_STORAGE_KEY;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(normalizeCardPackStock(stock)));
    if (safeAccountId) window.localStorage.setItem(CARD_COLLECTION_OWNER_STORAGE_KEY, safeAccountId);
    return true;
  } catch (error) {
    console.warn("Le stock TCG n'a pas pu être enregistré localement:", error);
    return false;
  }
}

function readStoredCardCollection(accountId = "") {
  if (typeof window === "undefined") return [];
  try {
    const safeAccountId = String(accountId || "");
    const scopedKey = safeAccountId ? `${CARD_COLLECTION_STORAGE_KEY}:${safeAccountId}` : CARD_COLLECTION_STORAGE_KEY;
    let raw = window.localStorage.getItem(scopedKey);
    if (safeAccountId && !raw) {
      const cachedOwnerId = window.localStorage.getItem(CARD_COLLECTION_OWNER_STORAGE_KEY) || "";
      const sessionId = window.localStorage.getItem(PLAYER_SESSION_STORAGE_KEY) || "";
      if (cachedOwnerId === safeAccountId || (!cachedOwnerId && sessionId === safeAccountId)) {
        raw = window.localStorage.getItem(CARD_COLLECTION_STORAGE_KEY);
        if (raw) {
          window.localStorage.setItem(scopedKey, raw);
          window.localStorage.setItem(CARD_COLLECTION_OWNER_STORAGE_KEY, safeAccountId);
        }
      }
    }
    const cards = JSON.parse(raw || "[]");
    return Array.isArray(cards) ? cards : [];
  } catch {
    return [];
  }
}

function writeStoredCardCollection(cards = [], accountId = "") {
  if (typeof window === "undefined") return;
  const safeAccountId = String(accountId || "");
  const storageKey = safeAccountId ? `${CARD_COLLECTION_STORAGE_KEY}:${safeAccountId}` : CARD_COLLECTION_STORAGE_KEY;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(Array.isArray(cards) ? cards : []));
    if (safeAccountId) window.localStorage.setItem(CARD_COLLECTION_OWNER_STORAGE_KEY, safeAccountId);
    return true;
  } catch (error) {
    console.warn("La collection TCG n'a pas pu être enregistrée localement:", error);
    return false;
  }
}

function readStoredPublicPage() {
  if (typeof window === "undefined") return "home";
  const requestedPage = new URLSearchParams(window.location.search).get("page");
  if (PUBLIC_PAGE_OPTIONS.some((page) => page.id === requestedPage)) return requestedPage;
  const storedPage = window.localStorage.getItem(PUBLIC_PAGE_STORAGE_KEY);
  return PUBLIC_PAGE_OPTIONS.some((page) => page.id === storedPage) ? storedPage : "home";
}

function writeStoredPublicPage(pageId = "home") {
  if (typeof window === "undefined") return;
  if (PUBLIC_PAGE_OPTIONS.some((page) => page.id === pageId)) window.localStorage.setItem(PUBLIC_PAGE_STORAGE_KEY, pageId);
}

function normalizeCardCollection(value) {
  if (typeof value === "string") {
    try {
      return normalizeCardCollection(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

function isObsoleteTcgDemoCard(card = {}) {
  const haystack = `${card.id || ""} ${card.cardId || ""} ${card.driverId || ""} ${card.ownedId || ""}`.toLowerCase();
  return OBSOLETE_TCG_DEMO_CARD_IDS.some((id) => haystack.includes(id));
}

function mergeLegacyCardCollections(primary = [], fallback = []) {
  const seen = new Set();
  return [...normalizeCardCollection(primary), ...normalizeCardCollection(fallback)].filter((card) => {
    const key = String(card?.ownedId || card?.id || `${card?.cardId || ""}-${card?.obtainedAtMs || ""}`);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function splitObsoleteTcgDemoCards(cards = []) {
  return normalizeCardCollection(cards).reduce((result, card) => {
    result[isObsoleteTcgDemoCard(card) ? "removed" : "kept"].push(card);
    return result;
  }, { kept: [], removed: [] });
}

function getNextCardPackInMs(stock, now = Date.now()) {
  const normalized = normalizeCardPackStock(stock, now);
  if (normalized.packs >= CARD_PACK_MAX_STOCK) return 0;
  const dayStart = getCardPackDayStartMs(now);
  const generatedToday = getDailyGeneratedCardPacks(now);
  const stockGeneratedToday = Number(normalized.generatedToday) || generatedToday;
  const nextGenerationAt = stockGeneratedToday >= CARD_PACK_MAX_STOCK
    ? dayStart + 24 * 60 * 60 * 1000 + CARD_PACK_REGEN_MS
    : dayStart + (stockGeneratedToday + 1) * CARD_PACK_REGEN_MS;
  return Math.max(0, nextGenerationAt - now);
}

function formatCardPackWait(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatAuctionTimeLeft(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}j ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

function getLatestCardObtainedAt(cards = []) {
  return normalizeCardCollection(cards).reduce((latest, card) => Math.max(latest, Number(card?.obtainedAtMs) || 0), 0);
}

function getOwnedCardInstanceKey(card = {}) {
  return String(card?.ownedId || card?.id || `${card?.cardId || ""}-${card?.obtainedAtMs || ""}-${card?.name || ""}`);
}

function removeOwnedCardInstance(cards = [], key = "") {
  let removed = false;
  const kept = [];
  normalizeCardCollection(cards).forEach((card) => {
    if (!removed && getOwnedCardInstanceKey(card) === key) {
      removed = true;
      return;
    }
    kept.push(card);
  });
  return { kept, removed };
}

function getCardBurnValue(card = {}) {
  const rarityId = card?.rarity?.id || "C";
  return CARD_BURN_VALUES[rarityId] || CARD_BURN_VALUES.C;
}

function getEasterEggStorageKey(playerId = "") {
  return playerId ? `${EASTER_EGG_STORAGE_KEY}:${playerId}` : EASTER_EGG_STORAGE_KEY;
}

function normalizeEasterEggIds(value) {
  if (!value) return [];
  if (typeof value === "string") {
    try {
      return normalizeEasterEggIds(JSON.parse(value));
    } catch {
      return value.split(",").map((item) => item.trim()).filter(Boolean);
    }
  }
  if (Array.isArray(value)) return [...new Set(value.map(String).filter(Boolean))];
  if (typeof value === "object") return normalizeEasterEggIds(Object.values(value));
  return [];
}

function normalizeIdList(value) {
  return Array.isArray(value) ? [...new Set(value.map((item) => String(item || "")).filter(Boolean))] : [];
}

function readStoredEasterEggIds(playerId = "") {
  if (typeof window === "undefined") return [];
  const keys = [EASTER_EGG_STORAGE_KEY];
  if (playerId) keys.push(getEasterEggStorageKey(playerId));
  return normalizeEasterEggIds(keys.flatMap((key) => {
    try {
      return JSON.parse(window.localStorage.getItem(key) || "[]");
    } catch {
      return [];
    }
  }));
}

function writeStoredEasterEggIds(playerId = "", eggIds = []) {
  if (typeof window === "undefined") return;
  const normalizedEggIds = normalizeEasterEggIds(eggIds);
  window.localStorage.setItem(EASTER_EGG_STORAGE_KEY, JSON.stringify(normalizedEggIds));
  if (playerId) window.localStorage.setItem(getEasterEggStorageKey(playerId), JSON.stringify(normalizedEggIds));
}

function getSeasonOptions() {
  return runtimeSeasonOptions;
}

function setRuntimeSeasonOptions(options) {
  runtimeSeasonOptions = options?.length ? options : DEFAULT_SEASON_OPTIONS;
}

function normalizeSeasonOptions(seasons = []) {
  const mapped = seasons.map((season) => ({
    id: normalizeSeasonId(season.id),
    name: season.name || season.id,
    sortOrder: Number(season.sort_order ?? season.sortOrder ?? getSeasonNumber(season.id)) || 0,
  })).filter((season) => season.id);
…145765 tokens truncated… gap: 12, alignContent: "stretch", overflow: "hidden" },
  collectionCardAccent: { position: "absolute", top: 0, left: 0, width: 5, height: "100%", opacity: .88, zIndex: 0 },
  collectionCardTop: { position: "relative", zIndex: 1, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, textTransform: "uppercase" },
  collectionCardHero: { position: "relative", zIndex: 1, minHeight: 160, borderRadius: 18, display: "grid", placeItems: "center", background: "radial-gradient(circle at center, rgba(255,255,255,.16), rgba(148,163,184,.08))", border: "1px solid rgba(255,255,255,.14)", overflow: "hidden" },
  collectionCardAvatar: { width: 112, height: 112, borderRadius: 18, display: "grid", placeItems: "center", background: "rgba(2,6,23,.34)", border: "1px solid rgba(255,255,255,.16)", fontWeight: 950, overflow: "hidden", boxShadow: "inset 0 0 28px rgba(255,255,255,.06), 0 16px 30px rgba(0,0,0,.22)" },
  collectionCardUnknownAvatar: { width: 94, height: 94, borderRadius: 18, display: "grid", placeItems: "center", background: "rgba(2,6,23,.7)", border: "1px solid rgba(203,213,225,.28)", color: "#cbd5e1", fontSize: 44, fontWeight: 950, boxShadow: "inset 0 0 28px rgba(255,255,255,.05), 0 16px 30px rgba(0,0,0,.24)" },
  collectionCardRank: { position: "absolute", right: 10, bottom: 10, minWidth: 38, height: 30, border: "1px solid currentColor", borderRadius: 999, display: "inline-grid", placeItems: "center", padding: "0 8px", background: "rgba(2,6,23,.72)", fontSize: 12, fontWeight: 950 },
  collectionCardDuplicateBadge: { position: "absolute", right: 12, top: 48, zIndex: 2, minWidth: 42, height: 30, display: "inline-grid", placeItems: "center", border: "1px solid currentColor", borderRadius: 999, background: "rgba(2,6,23,.78)", boxShadow: "0 10px 24px rgba(0,0,0,.28)", fontSize: 12, fontWeight: 950 },
  collectionCardLockedBadge: { position: "absolute", right: 12, top: 48, zIndex: 3, minHeight: 30, display: "inline-grid", placeItems: "center", border: "1px solid rgba(203,213,225,.55)", borderRadius: 999, background: "rgba(15,23,42,.84)", color: "#cbd5e1", padding: "0 10px", fontSize: 11, fontWeight: 950 },
  collectionCardText: { minWidth: 0 },
  collectionCardName: { margin: 0, fontSize: 24, lineHeight: 1.05, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  collectionCardInfoGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, position: "relative", zIndex: 1 },
  collectionCardInfoPill: { minHeight: 34, display: "grid", placeItems: "center", background: "rgba(255,255,255,.07)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 10, color: "#cbd5e1", fontSize: 12, fontWeight: 900, textAlign: "center", padding: "0 8px" },
  cardLabPack: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 18 },
  cardLabFlipShell: { minHeight: 330, perspective: 1200, transform: "translateY(0) scale(1)", transition: "transform .32s ease" },
  cardLabFlipShellActive: { transform: "translateY(-8px) scale(1.025)" },
  cardLabFlipInner: { position: "relative", width: "100%", minHeight: 330, transformStyle: "preserve-3d", transition: "transform .72s cubic-bezier(.2,.85,.2,1)" },
  cardLabCardBack: { position: "absolute", inset: 0, backfaceVisibility: "hidden", minHeight: 310, backgroundImage: "url('/card-back-urtt.png')", backgroundSize: "cover", backgroundPosition: "center", border: "2px solid #455574", borderRadius: 18, padding: 16, display: "grid", placeItems: "center", alignContent: "center", gap: 10, overflow: "hidden", boxShadow: "0 20px 55px rgba(0,0,0,.34)" },
  cardLabCard: { position: "absolute", inset: 0, backfaceVisibility: "hidden", transform: "rotateY(180deg)", minHeight: 310, background: "linear-gradient(160deg, rgba(15,23,42,.98), rgba(24,31,51,.96))", border: "2px solid #475569", borderRadius: 18, padding: 16, display: "grid", gap: 10, alignContent: "start", overflow: "hidden", isolation: "isolate" },
  cardLabFinalCard: { background: "radial-gradient(circle at 50% 0%, rgba(255,255,255,.16), transparent 34%), linear-gradient(160deg, rgba(21,26,43,.99), rgba(49,31,58,.98))" },
  cardLabNewsBadge: { position: "absolute", right: 5, bottom: 5, zIndex: 3, border: "1px solid rgba(255,255,255,.62)", borderRadius: 999, background: "linear-gradient(135deg, #fb7185, #e11d48)", color: "#fff", padding: "5px 9px", fontSize: 10, fontWeight: 1000, letterSpacing: ".12em", boxShadow: "0 5px 18px rgba(225,29,72,.42)" },
  cardLabCardTop: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 },
  cardLabPortrait: { position: "relative", zIndex: 1, height: 112, borderRadius: 16, display: "grid", placeItems: "center", background: "radial-gradient(circle at center, rgba(255,255,255,.16), rgba(148,163,184,.08))", border: "1px solid rgba(255,255,255,.12)", fontSize: 34, fontWeight: 950, overflow: "hidden" },
  cardLabLogo: { width: 82, height: 82, objectFit: "contain" },
  cardTeamLogo: { width: 82, height: 82, objectFit: "contain", display: "block" },
  cardSpecialLogo: { width: 82, height: 82, objectFit: "contain", display: "block" },
  cardLabCardName: { margin: 0, fontSize: 25, letterSpacing: "-.04em" },
  cardTitle: { margin: 0, fontSize: 22 },
  subTitle: { margin: "4px 0", fontSize: 18, fontWeight: 950 },
  stack: { display: "grid", gap: 12 },
  separator: { height: 1, background: "rgba(255,255,255,.12)", margin: "4px 0" },
  cardGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 14 },
  standingsGrid: { display: "grid", gridTemplateColumns: "1fr", gap: 22, width: "100%" },
  mediaGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 14 },
  mediaLinkCard: { display: "flex", alignItems: "center", gap: 12, background: "#27272a", border: "1px solid #3f3f46", borderRadius: 18, padding: 16, color: "white", textDecoration: "none" },
  mediaDot: { width: 14, height: 14, borderRadius: "50%", flex: "0 0 auto", boxShadow: "0 0 22px currentColor" },
  thanksCard: { marginTop: 14, background: "#18181b", border: "1px solid #3f3f46", borderRadius: 14, padding: 14, display: "grid", gap: 10 },
  thanksText: { color: "#d4d4d8", margin: 0, lineHeight: 1.45, whiteSpace: "pre-line" },
  thanksList: { display: "flex", flexWrap: "wrap", gap: 8 },
  thanksBadge: { background: "rgba(124,58,237,.2)", border: "1px solid rgba(168,85,247,.55)", borderRadius: 999, color: "white", fontWeight: 900, padding: "6px 10px" },
  developmentChartWrap: { display: "grid", gap: 14 },
  developmentChart: { width: "100%", minHeight: 340, background: "#09090b", border: "1px solid #27272a", borderRadius: 18 },
  developmentLegend: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" },
  developmentLegendItem: { display: "inline-flex", gap: 6, alignItems: "center", color: "#f4f4f5", fontWeight: 900, background: "#18181b", border: "1px solid #27272a", borderRadius: 999, padding: "6px 9px" },
  developmentBarChart: { display: "grid", gap: 8, background: "#09090b", border: "1px solid #3f3f46", borderRadius: 18, padding: 14, overflow: "hidden" },
  developmentBarRow: { minHeight: 34, display: "grid", alignItems: "center" },
  developmentBarTrack: { position: "relative", minHeight: 34, background: "#18181b", border: "1px solid #27272a", borderRadius: 8, overflow: "hidden" },
  developmentBarFill: { minHeight: 34, display: "grid", gridTemplateColumns: "42px minmax(0, 1fr) auto", alignItems: "center", gap: 8, padding: "0 52px 0 10px", color: "#09090b", fontWeight: 950, textShadow: "0 1px rgba(255,255,255,.35)", boxSizing: "border-box", transition: "width .25s ease" },
  developmentBarRank: { fontSize: 12, opacity: .8 },
  developmentBarName: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textTransform: "uppercase" },
  developmentBarValue: { color: "#09090b", whiteSpace: "nowrap" },
  developmentBarLogoSlot: { position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", width: 42, height: 28, display: "grid", placeItems: "center" },
  developmentBarLogo: { maxWidth: 40, maxHeight: 28, objectFit: "contain", filter: "drop-shadow(0 2px 4px rgba(0,0,0,.5))" },
  developmentBarFallback: { width: 32, height: 24, borderRadius: 6, display: "grid", placeItems: "center", color: "white", fontSize: 10, fontWeight: 950, border: "1px solid rgba(255,255,255,.4)" },
  developmentCards: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 16 },
  developmentCard: { background: "#101827", border: "1px solid #1f2937", borderRadius: 18, padding: 16, display: "grid", gap: 14, boxShadow: "0 18px 42px rgba(0,0,0,.22)" },
  developmentCardHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 },
  developmentStats: { display: "grid", gap: 8 },
  developmentStat: { background: "#151f2e", border: "1px solid #1f2937", borderRadius: 10, padding: 10, display: "grid", gridTemplateColumns: "minmax(0, 1fr) 48px 28px", alignItems: "center", gap: 8 },
  developmentStatLabel: { color: "#a1a1aa", margin: 0, fontSize: 13, minWidth: 0 },
  developmentDeltaSlot: { minWidth: 48, display: "flex", justifyContent: "center", alignItems: "center" },
  developmentStatValue: { textAlign: "right", fontWeight: 950 },
  developmentAdminGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))", gap: 14, marginTop: 16 },
  developmentAdminTeamCard: { background: "#101827", border: "1px solid #1f2937", borderTop: "4px solid #dc2626", borderRadius: 16, padding: 14, display: "grid", gap: 10 },
  developmentDrivers: { display: "grid", gap: 6 },
  devDeltaUp: { color: "#22c55e", fontSize: 12, fontWeight: 950 },
  devDeltaDown: { color: "#ef4444", fontSize: 12, fontWeight: 950 },
  previewNotice: { background: "rgba(124,58,237,.16)", border: "1px solid rgba(168,85,247,.55)", color: "#f5f3ff", borderRadius: 16, padding: "12px 14px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" },
  teamCard: { background: "#27272a", borderRadius: 20, padding: 18 },
  itemBox: { background: "#27272a", borderRadius: 18, padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" },
  itemBoxColumn: { background: "#27272a", borderRadius: 18, padding: 16, display: "grid", gap: 14 },
  panelTitle: { margin: "0 0 12px", color: "white", fontSize: 18, fontWeight: 950 },
  raceLibraryInfo: { minWidth: 180 },
  countryEditRow: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" },
  compactInput: { minWidth: 160, background: "#09090b", border: "1px solid #3f3f46", color: "white", borderRadius: 12, padding: "10px 12px", outline: "none" },
  actions: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 },
  editButton: { background: "#3f3f46", color: "white", border: 0, borderRadius: 12, padding: "10px 12px", fontWeight: 900, cursor: "pointer" },
  muted: { color: "#a1a1aa", margin: 0 },
  mutedSmall: { color: "#a1a1aa", margin: "4px 0 0", fontSize: 13 },
  tableWrap: { overflowX: "auto", maxWidth: "100%", WebkitOverflowScrolling: "touch", border: "1px solid #27272a", borderRadius: 18 },
  table: { width: "100%", borderCollapse: "collapse", minWidth: 850 },
  tableHead: { background: "#27272a" },
  th: { padding: "10px 9px", textAlign: "left", color: "#d4d4d8", whiteSpace: "nowrap" },
  sortHeaderButton: { background: "transparent", border: 0, color: "#d4d4d8", padding: 0, font: "inherit", fontWeight: 900, cursor: "pointer", textAlign: "left", whiteSpace: "nowrap" },
  sortHeaderButtonActive: { color: "#a855f7" },
  tr: { borderTop: "1px solid #27272a" },
  td: { padding: "10px 9px", verticalAlign: "top" },
  points: { color: "#f87171", fontSize: 20, fontWeight: 900 },
  twitchPointPair: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "flex-end", fontSize: 18, fontWeight: 950 },
  twitchPointGain: { color: "#22c55e", fontWeight: 950 },
  twitchPointLoss: { color: "#f87171", fontWeight: 950 },
  recordValue: { color: "#a855f7", fontWeight: 950 },
  label: { display: "grid", gap: 8 },
  labelText: { color: "#a1a1aa", fontSize: 14, fontWeight: 800 },
  input: { background: "#09090b", border: "1px solid #3f3f46", color: "white", borderRadius: 14, padding: 13, outline: "none", width: "100%", boxSizing: "border-box" },
  fullButton: { background: "#dc2626", color: "white", border: 0, borderRadius: 16, padding: 14, fontWeight: 900, cursor: "pointer" },
  searchBox: { background: "#27272a", borderRadius: 16, padding: "12px 14px", marginBottom: 14, display: "flex", gap: 8, alignItems: "center" },
  searchInput: { flex: 1, background: "transparent", border: 0, color: "white", outline: "none" },
  colorInputRow: { display: "grid", gridTemplateColumns: "56px 1fr", gap: 10, alignItems: "center" },
  colorInput: { width: 56, height: 46, border: "1px solid #3f3f46", borderRadius: 14, background: "#09090b", padding: 4, cursor: "pointer" },
  formGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 12 },
  permissionCategoryGrid: { display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 },
  permissionCategoryPill: { display: "inline-flex", alignItems: "center", gap: 8, border: "1px solid #3f3f46", borderRadius: 999, padding: "10px 13px", color: "white", fontWeight: 900, cursor: "pointer" },
  permissionPageGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 10, marginTop: 10 },
  permissionPagePill: { display: "inline-flex", alignItems: "center", gap: 8, border: "1px solid #3f3f46", borderRadius: 14, padding: "11px 12px", color: "white", fontWeight: 900, cursor: "pointer" },
  identity: { display: "flex", alignItems: "center", gap: 10, minWidth: 0 },
  identityText: { minWidth: 0 },
  logoSmall: {
  width: 44,
  height: 44,
  borderRadius: 14,
  objectFit: "contain",
  objectPosition: "center",
  background: "#111827",
  padding: 4,
},
  retiredLogoSmall: { background: "#050505", padding: 2 },
  fallbackLogo: { width: 44, height: 44, borderRadius: 12, display: "grid", placeItems: "center", color: "white", fontWeight: 900, fontSize: 12, boxSizing: "border-box", lineHeight: 1 },
  crownBox: { display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" },
  crownStarBox: { display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap", minWidth: 82 },
  crownStar: { width: 26, height: 26, borderRadius: "50%", border: "1px solid currentColor", background: "rgba(255,255,255,.06)", display: "inline-grid", placeItems: "center", fontSize: 17, lineHeight: 1, fontWeight: 950 },
  crownStarInactive: { color: "#71717a", borderColor: "#3f3f46", boxShadow: "none", opacity: .55 },
  badgeGreen: { background: "rgba(34,197,94,.15)", color: "#86efac", padding: "6px 10px", borderRadius: 999, fontSize: 12, fontWeight: 900, display: "inline-block", margin: 2 },
  badgeRed: { background: "rgba(239,68,68,.16)", color: "#fecaca", border: "1px solid rgba(248,113,113,.45)", padding: "6px 10px", borderRadius: 999, fontSize: 12, fontWeight: 900, display: "inline-block", margin: 2 },
  badgeDark: { background: "#3f3f46", color: "#d4d4d8", padding: "6px 10px", borderRadius: 999, fontSize: 12, fontWeight: 900, display: "inline-block", margin: 2 },
  titleBadgeRow: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" },
  titleBadge: { background: "rgba(168,85,247,.16)", color: "#c084fc", border: "1px solid rgba(168,85,247,.45)", padding: "6px 9px", borderRadius: 999, fontSize: 12, fontWeight: 950, whiteSpace: "nowrap" },
  teamShareBadge: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 48, background: "rgba(168,85,247,.16)", border: "1px solid rgba(216,180,254,.36)", color: "#f5d0fe", borderRadius: 999, padding: "5px 8px", fontWeight: 950, fontSize: 12 },
  positionDeltaUp: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 54, background: "rgba(34,197,94,.16)", border: "1px solid rgba(134,239,172,.45)", color: "#86efac", borderRadius: 999, padding: "6px 10px", fontWeight: 950, fontSize: 13 },
  positionDeltaDown: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 54, background: "rgba(239,68,68,.16)", border: "1px solid rgba(248,113,113,.45)", color: "#fecaca", borderRadius: 999, padding: "6px 10px", fontWeight: 950, fontSize: 13 },
  positionDeltaEqual: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 54, background: "rgba(161,161,170,.14)", border: "1px solid rgba(212,212,216,.24)", color: "#d4d4d8", borderRadius: 999, padding: "6px 10px", fontWeight: 950, fontSize: 13 },
  seasonSelect: { background: "#18181b", border: "1px solid #27272a", color: "white", padding: "12px 16px", borderRadius: 999, fontWeight: 900, outline: "none", cursor: "pointer" },
  categorySelect: { background: "#18181b", border: "1px solid #27272a", color: "white", padding: "12px 16px", borderRadius: 999, fontWeight: 900, outline: "none", cursor: "pointer" },
  resultsInfo: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, alignItems: "end", background: "#27272a", borderRadius: 18, padding: 16 },
  resultsSelect: { background: "#09090b", border: "1px solid #3f3f46", color: "white", borderRadius: 14, padding: 14, outline: "none", fontWeight: 700 },
  quickResultBox: { background: "#202024", border: "1px solid #3f3f46", borderRadius: 18, padding: 16, display: "grid", gap: 12 },
  positionGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10, marginTop: 10 },
  positionPick: { display: "grid", gridTemplateColumns: "44px minmax(0, 1fr)", alignItems: "center", gap: 8, color: "#f4f4f5", fontWeight: 900 },
  positionInput: { width: 90, background: "#09090b", border: "1px solid #3f3f46", color: "white", borderRadius: 12, padding: 10, outline: "none" },
  easterEggGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 16 },
  easterEggSquare: { minHeight: 220, borderRadius: 20, padding: 18, display: "grid", gridTemplateRows: "auto 1fr auto", gap: 14, border: "1px solid #3f3f46", overflow: "hidden", position: "relative" },
  easterEggUnlocked: { background: "linear-gradient(135deg, rgba(39,39,42,.98), rgba(76,29,149,.48))", borderColor: "rgba(168,85,247,.72)", boxShadow: "0 18px 40px rgba(0,0,0,.32), 0 0 28px rgba(168,85,247,.16)" },
  easterEggLocked: { background: "linear-gradient(135deg, rgba(24,24,27,.98), rgba(9,9,11,.96))", borderStyle: "dashed", filter: "saturate(.62)" },
  easterEggSquareTop: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 },
  easterEggNumber: { color: "#a1a1aa", fontWeight: 950, letterSpacing: ".08em" },
  easterEggCenter: { display: "grid", placeItems: "center", textAlign: "center", gap: 8 },
  easterEggTitle: { color: "white", fontSize: 24, lineHeight: 1.08 },
  easterEggText: { color: "#d4d4d8", margin: 0, lineHeight: 1.45, fontSize: 14 },
  feedbackButton: { position: "fixed", right: 22, bottom: 22, width: 58, height: 58, borderRadius: "50%", border: "1px solid rgba(220,164,248,.6)", background: "linear-gradient(135deg,#bd00e9,#2563eb)", color: "white", fontSize: 24, fontWeight: 950, cursor: "pointer", zIndex: 45, boxShadow: "0 18px 42px rgba(189,0,233,.28)" },
  feedbackModal: { width: "min(620px, 100%)", maxHeight: "90vh", overflow: "auto", background: "linear-gradient(135deg, rgba(22,31,54,.98), rgba(36,26,60,.98))", border: "1px solid #4a5270", borderRadius: 24, padding: 20, display: "grid", gap: 14, boxShadow: "0 28px 85px rgba(0,0,0,.5)" },
  feedbackModalHeader: { background: "rgba(20,26,40,.74)", border: "1px solid #30394b", borderRadius: 18, padding: 18, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14 },
  feedbackModalTitle: { margin: "6px 0 0", fontSize: 30, letterSpacing: "-.045em", lineHeight: 1.05 },
  feedbackCloseButton: { background: "#222a39", color: "white", border: "1px solid #33415f", padding: "12px 16px", borderRadius: 14, fontWeight: 900, cursor: "pointer" },
  feedbackAccountLine: { color: "#bec5d3", margin: 0, fontSize: 13 },
  feedbackChoice: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 },
  feedbackChoiceButton: { background: "#141a28", border: "1px solid #30394b", color: "#c0cadb", borderRadius: 12, padding: 12, fontWeight: 900, cursor: "pointer" },
  feedbackChoiceActive: { background: "linear-gradient(135deg,#2563eb,#8b5cf6)", borderColor: "#a78bfa", color: "white" },
  feedbackInput: { background: "#141a28", border: "1px solid #30394b", color: "#f4f7fb", borderRadius: 12, padding: 13, outline: "none", width: "100%", boxSizing: "border-box" },
  feedbackTextarea: { background: "#141a28", border: "1px solid #30394b", color: "#f4f7fb", borderRadius: 12, padding: 13, outline: "none", width: "100%", resize: "vertical", boxSizing: "border-box", fontFamily: "inherit" },
  feedbackStatus: { color: "#dca4f8", margin: 0, fontSize: 13, fontWeight: 800 },
  feedbackSubmitButton: { background: "linear-gradient(135deg,#bd00e9,#2563eb)", color: "white", border: 0, borderRadius: 12, padding: 14, fontWeight: 950, cursor: "pointer", boxShadow: "0 16px 35px rgba(37,99,235,.22)" },
  feedbackRequestGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 14 },
  feedbackRequestCard: { background: "linear-gradient(135deg, rgba(20,26,40,.96), rgba(31,37,58,.92))", border: "1px solid #34415c", borderRadius: 18, padding: 16, display: "grid", gap: 14 },
  feedbackRequestTop: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap" },
  feedbackRequestTitle: { margin: "8px 0 0", fontSize: 20, lineHeight: 1.15 },
  feedbackRequestContent: { margin: 0, color: "#d7deea", lineHeight: 1.5, whiteSpace: "pre-line" },
  feedbackRequestFooter: { borderTop: "1px solid #30394b", paddingTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  publicLink: { color: "#d954f4", fontWeight: 900, textDecoration: "none" },
  textarea: { background: "#09090b", border: "1px solid #3f3f46", color: "white", borderRadius: 14, padding: 13, outline: "none", width: "100%", resize: "vertical", boxSizing: "border-box", fontFamily: "inherit" },
  dateField: { display: "grid", gap: 4, marginTop: 8, maxWidth: 260 },
  dateInput: { background: "#09090b", border: "1px solid #3f3f46", color: "white", borderRadius: 12, padding: 10, outline: "none" },
  countdownBox: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 18, flexWrap: "wrap" },
  countdownRace: { display: "block", fontSize: 24, lineHeight: 1.1 },
  countdownGrid: { display: "grid", gridTemplateColumns: "repeat(4, minmax(64px, 1fr))", gap: 10, minWidth: "min(100%, 340px)" },
  countdownUnit: { background: "#27272a", border: "1px solid #3f3f46", borderRadius: 12, padding: "12px 10px", textAlign: "center", display: "grid", gap: 4 },
  calendarLinks: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 },
  calendarLinksCompact: { marginTop: 8 },
  calendarLink: { background: "#2563eb", color: "white", border: "1px solid rgba(255,255,255,.18)", borderRadius: 999, padding: "8px 10px", fontSize: 12, fontWeight: 900, textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" },
  calendarFeedBox: { marginTop: 16, borderTop: "1px solid #27272a", paddingTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" },
  upcomingList: { display: "grid", gap: 8, marginTop: 16, borderTop: "1px solid #27272a", paddingTop: 14 },
  upcomingItem: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, background: "#27272a", border: "1px solid #3f3f46", borderRadius: 12, padding: "10px 12px", flexWrap: "wrap" },
  upcomingMeta: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
  emptyBox: { textAlign: "center", border: "1px dashed #3f3f46", borderRadius: 24, padding: 24, color: "#a1a1aa" },
  popupOverlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,.65)", display: "grid", placeItems: "center", zIndex: 50, padding: 24 },
  popupCard: { width: "100%", maxWidth: 430, background: "#18181b", border: "1px solid #3f3f46", borderRadius: 28, padding: 28, textAlign: "center", boxShadow: "0 30px 80px rgba(0,0,0,.45)" },
  popupIcon: { fontSize: 44, marginBottom: 10 },
  popupTitle: { margin: "0 0 10px", fontSize: 28 },
  detailOverlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,.72)", zIndex: 5000, padding: 24, display: "grid", placeItems: "center" },
  detailModal: { position: "relative", zIndex: 5001, width: "min(1040px, 100%)", maxHeight: "90vh", overflow: "auto", display: "grid", gap: 18 },
  publicRaceCard: { background: "#27272a", borderRadius: 22, padding: 18, display: "grid", gap: 16 },
  publicRaceHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 },
  worldPage: { display: "grid", gap: 22 },
  worldHero: { width: "min(720px, 100%)", margin: "0 auto", textAlign: "center", border: "1px solid #a855f7", borderRadius: 18, padding: "18px 22px", background: "rgba(9,9,11,.76)", boxShadow: "0 0 34px rgba(168,85,247,.22)" },
  worldTitle: { margin: 0, fontSize: 34, letterSpacing: 1, textTransform: "uppercase" },
  worldSubtitle: { margin: "8px 0 0", color: "#d4d4d8", fontSize: 13 },
  worldMapShell: { position: "relative", minHeight: 620, border: "1px solid #27272a", borderRadius: 22, overflow: "hidden", background: "radial-gradient(circle at center, rgba(192,0,255,.18), transparent 36%), linear-gradient(135deg, #06020a, #160020)" },
  worldLeafletMap: { position: "absolute", inset: 0, height: "100%", width: "100%", background: "transparent" },
  worldLegend: { position: "absolute", left: 18, bottom: 18, zIndex: 1000, padding: "12px 14px", borderRadius: 14, border: "1px solid rgba(192,0,255,.65)", background: "rgba(10,4,18,.82)", color: "white", boxShadow: "0 0 28px rgba(0,0,0,.4)", display: "grid", gap: 6 },
  worldSwatch: { width: 18, height: 12, borderRadius: 4, display: "inline-block", marginRight: 8 },
  worldSearch: { position: "absolute", right: 18, bottom: 18, zIndex: 1000, width: "min(310px, calc(100% - 36px))", borderRadius: 14, border: "1px solid rgba(192,0,255,.65)", background: "rgba(10,4,18,.82)", padding: 10, boxShadow: "0 0 28px rgba(0,0,0,.4)" },
  worldSearchInput: { width: "100%", boxSizing: "border-box", border: "1px solid rgba(255,255,255,.16)", outline: "none", borderRadius: 10, background: "rgba(255,255,255,.08)", color: "white", padding: "10px 12px", fontSize: 15 },
  worldCountrySummary: { position: "absolute", left: 18, top: 18, zIndex: 1000, maxWidth: "min(520px, calc(100% - 36px))", borderRadius: 14, border: "1px solid rgba(192,0,255,.65)", background: "rgba(10,4,18,.82)", padding: "12px 14px", boxShadow: "0 0 28px rgba(0,0,0,.4)", display: "grid", gap: 4 },
  worldEmpty: { position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#d4d4d8", zIndex: 1001, background: "rgba(9,9,11,.72)" },
  raceTitle: { margin: "4px 0 0", fontSize: 22 },
  raceTitleButton: { margin: "4px 0 0", padding: 0, border: 0, background: "transparent", color: "white", fontSize: 22, fontWeight: 900, cursor: "pointer", textAlign: "left", textDecoration: "underline", textDecorationColor: "#dc2626", textUnderlineOffset: 5 },
  raceStatsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 },
  raceStat: { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 16, padding: 14, display: "grid", gap: 5 },
  gpDetailPanel: { display: "grid", gap: 22, marginTop: 22 },
  gpDetailHeader: { background: "#18181b", border: "1px solid #27272a", borderRadius: 26, padding: 22, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 18 },
  gpDetailTitle: { margin: "8px 0 0", fontSize: 34, lineHeight: 1 },
  raceColumnTitle: { display: "block", fontWeight: 900 },
  raceColumnSub: { display: "block", color: "#a1a1aa", fontSize: 11, maxWidth: 85, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  raceResultCell: { display: "grid", gap: 3, minWidth: 72 },
  compactRaceResultCell: { display: "grid", justifyItems: "center", gap: 2, fontSize: 12, lineHeight: 1.1 },
  compactRaceBadges: { color: "#86efac", fontSize: 10, fontWeight: 950 },
  raceBadges: { color: "#86efac", fontSize: 11, fontWeight: 900 },
  teamPreview: { background: "#27272a", borderRadius: 18, padding: 14, display: "grid", gap: 8 },
  nameButton: { background: "transparent", border: 0, color: "white", padding: 0, cursor: "pointer", textAlign: "left" },
  categoryBadge: { background: "#dc2626", color: "white", borderRadius: 999, padding: "5px 9px", fontSize: 12, fontWeight: 900, display: "inline-block", margin: 2 },
  categoryCheckboxGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))", gap: 8 },
  checkboxPill: { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 999, padding: "9px 12px", fontWeight: 900 },
  fileInput: { background: "#09090b", border: "1px solid #3f3f46", color: "white", borderRadius: 14, padding: 13, cursor: "pointer" },
  logoPreviewBox: { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 18, padding: 14 },
  errorBox: { background: "rgba(127,29,29,.35)", border: "1px solid #7f1d1d", borderRadius: 18, padding: 14, marginTop: 16 },
};

