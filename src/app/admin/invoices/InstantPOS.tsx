"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createClient } from "@/utils/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import {
  Store, UserCircle, Plus, Trash2, RefreshCw,
  CheckCircle2, AlertCircle, ShoppingCart,
  Building2, Receipt, Download, Banknote,
  ArrowRight, Tag, Eye, Layers, FileText, Search,
  Home, X, AlertTriangle, Calendar, SlidersHorizontal,
  Filter, RotateCcw, ChevronDown, Check,
} from "lucide-react";
import { format, parseISO, startOfMonth, endOfMonth, subMonths } from "date-fns";
import toast from "react-hot-toast";
import { pdf } from "@react-pdf/renderer";
import { InstantInvoiceDocument } from "./InstantInvoiceDocument";
import { getInstantInvoiceUploadSignature, deleteInstantInvoice } from "./actions";
import InvoiceExportModal from "./InvoiceExportModal";
import DotsLoader from "@/components/common/DotsLoader";
import { TableSkeleton } from "@/components/common/Skeleton";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
type Company = { id: number; name: string };
type Unit = { id: number; company_id: number; unit_number: string; building_name: string | null };
type InventoryItem = { id: number; item_name: string; current_stock: number; base_price: number };

type ComboboxOption = {
  id: string;
  label: string;
  searchText: string;
  subLabel?: string;
  badge?: string;
  isSelected?: boolean;
};

const formatUnitLabel = (unit?: Pick<Unit, "unit_number" | "building_name"> | null, fallbackId?: number) => {
  if (!unit) return fallbackId !== undefined ? `Unit ${fallbackId}` : "";
  return `Unit ${unit.unit_number}${unit.building_name ? ` – ${unit.building_name}` : ""}`;
};

/** Searchable dropdown showing all options on open and filtering by space-separated tokens as the user types. */
function SearchableCombobox({
  options,
  value,
  displayValueOverride,
  onSelect,
  onClear,
  placeholder,
  icon,
  emptyMessage = "No results found",
  disabled = false,
  dropdownMinWidth,
  preferredAlign = "left",
}: {
  options: ComboboxOption[];
  value: string;
  displayValueOverride?: string;
  onSelect: (id: string) => void;
  onClear?: () => void;
  placeholder: string;
  icon?: React.ReactNode;
  emptyMessage?: string;
  disabled?: boolean;
  dropdownMinWidth?: number;
  preferredAlign?: "left" | "right";
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const computeDropdownStyle = useCallback((): React.CSSProperties => {
    if (typeof window === "undefined" || !wrapperRef.current) return {};
    const rect = wrapperRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const gutter = 16;

    if (vw < 640 || !dropdownMinWidth) {
      return { left: 0, width: "100%" };
    }

    const desiredWidth = Math.min(Math.max(rect.width, dropdownMinWidth), vw - gutter * 2);

    if (preferredAlign === "right") {
      if (rect.right - desiredWidth >= gutter) {
        return { right: 0, width: desiredWidth };
      }
      const leftOffset = Math.max(gutter - rect.left, Math.min(0, vw - gutter - rect.left - desiredWidth));
      return { left: leftOffset, width: desiredWidth };
    }

    if (rect.left + desiredWidth <= vw - gutter) {
      return { left: 0, width: desiredWidth };
    }
    const leftOffset = Math.max(gutter - rect.left, vw - gutter - rect.left - desiredWidth);
    return { left: leftOffset, width: desiredWidth };
  }, [dropdownMinWidth, preferredAlign]);

  const openDropdown = useCallback(() => {
    if (disabled) return;
    setDropdownStyle(computeDropdownStyle());
    setIsOpen(true);
    setSearchTerm("");
    setHighlightedIndex(0);
  }, [disabled, computeDropdownStyle]);

  const filteredOptions = useMemo(() => {
    const tokens = searchTerm.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return options;
    return options.filter((opt) => {
      const haystack = opt.searchText.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [options, searchTerm]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchTerm("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => setDropdownStyle(computeDropdownStyle());
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isOpen, computeDropdownStyle]);

  const activeHighlightIndex = filteredOptions.length > 0
    ? Math.min(highlightedIndex, filteredOptions.length - 1)
    : 0;

  useEffect(() => {
    if (isOpen && optionRefs.current[activeHighlightIndex]) {
      optionRefs.current[activeHighlightIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeHighlightIndex, isOpen]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.id === value),
    [options, value]
  );

  const closedDisplayValue = displayValueOverride ?? (selectedOption ? selectedOption.label : "");
  const showClear = Boolean(onClear && closedDisplayValue && !disabled);

  const commitSelection = (opt: ComboboxOption) => {
    onSelect(opt.id);
    setIsOpen(false);
    setSearchTerm("");
    setHighlightedIndex(0);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "Enter") {
        openDropdown();
        e.preventDefault();
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0 ? 0 : Math.min(prev + 1, filteredOptions.length - 1)
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setHighlightedIndex((prev) => Math.max(prev - 1, 0));
        break;
      case "Enter":
        e.preventDefault();
        if (filteredOptions[activeHighlightIndex]) {
          commitSelection(filteredOptions[activeHighlightIndex]);
        }
        break;
      case "Escape":
        e.preventDefault();
        setIsOpen(false);
        setSearchTerm("");
        setHighlightedIndex(0);
        inputRef.current?.blur();
        break;
    }
  };

  return (
    <div className="relative w-full" ref={wrapperRef}>
      <div className="relative">
        {icon && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500 pointer-events-none">
            {icon}
          </span>
        )}
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          title={closedDisplayValue || undefined}
          value={isOpen ? searchTerm : closedDisplayValue}
          placeholder={isOpen && closedDisplayValue ? closedDisplayValue : placeholder}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setHighlightedIndex(0);
            if (!isOpen) {
              setDropdownStyle(computeDropdownStyle());
              setIsOpen(true);
            }
          }}
          onFocus={openDropdown}
          onClick={() => {
            if (!isOpen) openDropdown();
          }}
          onKeyDown={handleKeyDown}
          className={`w-full ${icon ? "pl-9" : "pl-4"} ${showClear ? "pr-16" : "pr-10"} py-3 bg-white dark:bg-[#070b14] border ${isOpen ? "border-indigo-400 ring-2 ring-indigo-500/15" : "border-gray-200 dark:border-slate-700"} rounded-xl outline-none text-sm font-black text-gray-900 dark:text-white shadow-sm transition-all placeholder:text-gray-400 dark:placeholder:text-slate-500 placeholder:font-bold disabled:opacity-50`}
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {showClear && (
            <button
              type="button"
              tabIndex={-1}
              title="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onClear?.();
                setSearchTerm("");
                setHighlightedIndex(0);
                setIsOpen(false);
              }}
              className="p-1.5 rounded-lg text-gray-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-rose-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onClick={() => {
              if (disabled) return;
              if (isOpen) {
                setIsOpen(false);
                setSearchTerm("");
                setHighlightedIndex(0);
              } else {
                openDropdown();
                inputRef.current?.focus();
              }
            }}
            className="p-1.5 rounded-lg text-gray-400 dark:text-slate-500 hover:text-gray-700 dark:hover:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
          >
            <ChevronDown size={16} className={`transition-transform duration-150 ${isOpen ? "rotate-180 text-indigo-500" : ""}`} />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            style={dropdownStyle}
            className="absolute z-50 mt-1.5 bg-white dark:bg-[#0c1427] border border-gray-200 dark:border-slate-700/80 rounded-xl shadow-2xl dark:shadow-[0_16px_44px_rgba(0,0,0,0.65)] max-h-72 overflow-y-auto py-1"
          >
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt, index) => {
                const isHighlighted = index === activeHighlightIndex;
                return (
                  <button
                    key={opt.id}
                    ref={(el) => { optionRefs.current[index] = el; }}
                    type="button"
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => commitSelection(opt)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors border-b border-gray-50 dark:border-slate-800/60 last:border-0 cursor-pointer ${
                      isHighlighted
                        ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200"
                        : "text-gray-800 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="font-black text-[13px] break-words">
                          {opt.label}
                        </span>
                        {opt.subLabel && (
                          <span className="text-xs font-semibold text-gray-500 dark:text-slate-400 break-words">
                            · {opt.subLabel}
                          </span>
                        )}
                      </div>
                      {opt.badge && (
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                          <Building2 size={11} className="shrink-0 opacity-80" />
                          <span className="break-words">{opt.badge}</span>
                        </div>
                      )}
                    </div>
                    {opt.isSelected && (
                      <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })
            ) : (
              <div className="px-4 py-5 text-xs font-bold text-gray-400 dark:text-slate-500 text-center">
                {emptyMessage}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type InvoiceItem = {
  id: string;
  type: "inventory" | "custom";
  equipment_id?: number | null;
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
};

// Items keyed by unit id (0 = walk-in / no unit)
type ItemsByUnit = Record<number, InvoiceItem[]>;

// ─────────────────────────────────────────────────────────────────────────────
// Delete Confirmation Modal
// ─────────────────────────────────────────────────────────────────────────────
function DeleteConfirmModal({
  invoice,
  onConfirm,
  onCancel,
  loading,
}: {
  invoice: any;
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onCancel} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="relative bg-white dark:bg-[#0c1427] rounded-3xl shadow-2xl w-full max-w-md p-8 z-10 border border-gray-100 dark:border-slate-800"
      >
        <div className="flex items-center justify-center w-14 h-14 bg-red-100 dark:bg-rose-950/40 rounded-2xl mx-auto mb-4">
          <AlertTriangle size={28} className="text-red-600 dark:text-rose-400" />
        </div>
        <h2 className="text-xl font-black text-gray-900 dark:text-white text-center mb-1">Delete this Invoice?</h2>
        <p className="text-sm font-bold text-gray-500 dark:text-slate-400 text-center mb-5">This action cannot be undone.</p>
        <div className="bg-red-50 dark:bg-rose-950/20 border border-red-100 dark:border-rose-900/40 rounded-2xl p-4 mb-5 space-y-2">
          <div className="flex justify-between"><span className="text-xs font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest">Invoice No</span><span className="text-sm font-black text-gray-900 dark:text-white">{invoice.invoice_no}</span></div>
          <div className="flex justify-between"><span className="text-xs font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest">Customer</span><span className="text-sm font-bold text-gray-700 dark:text-slate-300">{invoice.client_type === "registered" ? invoice.companies?.name : invoice.customer_name}</span></div>
          <div className="flex justify-between"><span className="text-xs font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest">Amount</span><span className="text-sm font-black text-red-600 dark:text-rose-400">AED {Number(invoice.total_amount).toFixed(2)}</span></div>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl p-3 mb-5 flex gap-2">
          <AlertCircle size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs font-bold text-amber-800 dark:text-amber-300 leading-relaxed">The PDF will be permanently removed from cloud storage. Inventory stock deducted by this invoice will NOT be restored automatically.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={onCancel} disabled={loading} className="flex-1 py-3.5 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 font-black rounded-2xl transition-all disabled:opacity-50 cursor-pointer">Cancel</button>
          <button onClick={onConfirm} disabled={loading} className="flex-1 py-3.5 bg-red-600 hover:bg-red-700 text-white font-black rounded-2xl transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer">
            {loading ? <DotsLoader size="xs" variant="white" label="Deleting..." /> : <><Trash2 size={15} /> Yes, Delete</>}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
export default function InstantPOS({ 
  companies,
  activeTab: externalTab,
  onTabChangeAction
}: { 
  companies: Company[];
  activeTab?: "create" | "history";
  onTabChangeAction?: (tab: "create" | "history") => void;
}) {
  const supabase = createClient();

  // ── Tab & Loading ──────────────────────────────────────────────────────────
  const [internalTab, setInternalTab] = useState<"create" | "history">("create");
  const activeTab = externalTab || internalTab;

  const setActiveTab = (tab: "create" | "history") => {
    if (onTabChangeAction) onTabChangeAction(tab);
    else setInternalTab(tab);
  };

  const [loading, setLoading] = useState(false);

  // ── Invoice Date & Export Modal ────────────────────────────────────────────
  const [invoiceDate, setInvoiceDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // ── 2-Month Pagination & Infinite Scroll ───────────────────────────────────
  const [cursorEndDate, setCursorEndDate] = useState<Date>(startOfMonth(subMonths(new Date(), 1)));
  const [earliestInvoiceDate, setEarliestInvoiceDate] = useState<string | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const observerTarget = useRef<HTMLDivElement>(null);

  // ── Advanced Filters & Sorting (History Tab) ───────────────────────────────
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid' | 'merged'>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [dateFilterPreset, setDateFilterPreset] = useState<'loaded' | 'this_month' | 'prev_month' | 'all_time' | 'custom'>('loaded');
  const [customFilterStart, setCustomFilterStart] = useState("");
  const [customFilterEnd, setCustomFilterEnd] = useState("");
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'amount_high' | 'amount_low'>('newest');

  // ── Data ───────────────────────────────────────────────────────────────────
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [allUnits, setAllUnits] = useState<Unit[]>([]);
  const [monthlyInvoices, setMonthlyInvoices] = useState<any[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, string>>({});
  const profilesMapRef = useRef<Record<string, string>>({});
  profilesMapRef.current = profilesMap;

  // ── Helper: Scope profile lookup only to creator IDs that the page needs ─────
  const loadProfilesForIds = useCallback(async (ids: (string | null | undefined)[]) => {
    const validIds = ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
    const missingIds = Array.from(new Set(validIds.filter(id => !profilesMapRef.current[id])));
    if (missingIds.length === 0) return;
    const { data } = await supabase.from("profiles").select("id, username, full_name").in("id", missingIds);
    if (data && data.length > 0) {
      setProfilesMap(prev => {
        const next = { ...prev };
        data.forEach((p: any) => {
          next[p.id] = p.username || p.full_name || "Admin";
        });
        return next;
      });
    }
  }, [supabase]);

  // ── Invoice Header ─────────────────────────────────────────────────────────
  const [invoiceNo, setInvoiceNo] = useState("");
  const [clientType, setClientType] = useState<"registered" | "walk_in">("walk_in");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [walkInName, setWalkInName] = useState("");

  // ── Unit Selection (registered clients only) ───────────────────────────────
  const [selectedUnitIds, setSelectedUnitIds] = useState<number[]>([]);

  // ── Items per unit (unitId 0 = walk-in / no-unit mode) ────────────────────
  const [itemsByUnit, setItemsByUnit] = useState<ItemsByUnit>({ 0: [] });
  const [activeUnitTab, setActiveUnitTab] = useState<number>(0);

  // ── Bill Settings ──────────────────────────────────────────────────────────
  const [discount, setDiscount] = useState<number>(0);
  const [discountMode, setDiscountMode] = useState<'percent' | 'manual'>('manual');
  const [discountPercent, setDiscountPercent] = useState<string>("");
  const [discountRemarks, setDiscountRemarks] = useState<string>("");
  const [isPaid, setIsPaid] = useState<boolean>(false);

  // ── Save Progress ──────────────────────────────────────────────────────────
  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState("");

  // ── Delete Modal ───────────────────────────────────────────────────────────
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  // ── History Search ─────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");

  // ── Bank Details ───────────────────────────────────────────────────────────
  const [bankDetails, setBankDetails] = useState({
    bankName: "EMIRATES NBD",
    accountName: "BISHNU BAHADUR THAPA",
    accountNumber: "125937795501",
    iban: "AE83 0260 0001 2593 7795 501",
    swift: "EBILAEAD",
    routingNo: "302620000",
  });

  // ─────────────────────────────────────────────────────────────────────────
  const generateInvoiceNo = () => {
    setInvoiceNo(`BTM-INST-${format(new Date(), "ddMMyy-HHmm")}`);
  };

  useEffect(() => {
    generateInvoiceNo();
    fetchInventory();
    fetchAllUnits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchInventory = async () => {
    const { data } = await supabase.from("equipment_master").select("id, item_name, current_stock, base_price").order("item_name");
    if (data) setInventory(data);
  };

  const fetchAllUnits = async () => {
    const { data } = await supabase
      .from("units")
      .select("id, company_id, unit_number, building_name")
      .order("unit_number");
    if (data) setAllUnits(data);
  };

  // Initial fetch: Last 2 Months
  const fetchHistory = async () => {
    setLoading(true);
    const now = new Date();
    const twoMonthsAgo = startOfMonth(subMonths(now, 1)); // 2 full calendar months
    const twoMonthsAgoStr = format(twoMonthsAgo, 'yyyy-MM-dd');

    const [instRes, monthlyRes, earliestRes] = await Promise.all([
      supabase
        .from("instant_invoices")
        .select("*, subtotal, discount, discount_remarks, companies(name)")
        .gte("invoice_date", twoMonthsAgoStr)
        .order("invoice_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("invoices")
        .select("id, invoice_no, is_paid, instant_invoice_ids")
        .order("invoice_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("instant_invoices")
        .select("invoice_date")
        .order("invoice_date", { ascending: true })
        .limit(1),
    ]);

    if (instRes.data) {
      setHistory(instRes.data);
      loadProfilesForIds(instRes.data.map((i: any) => i.created_by));
    }
    if (monthlyRes.data) setMonthlyInvoices(monthlyRes.data);

    const earliest = earliestRes.data?.[0]?.invoice_date || null;
    setEarliestInvoiceDate(earliest);
    if (earliest && twoMonthsAgoStr <= earliest) {
      setHasMoreHistory(false);
    }
    setLoading(false);
  };

  const loadMoreHistory = useCallback(async () => {
    if (loadingMore || !hasMoreHistory || dateFilterPreset !== 'loaded') return;
    setLoadingMore(true);
    try {
      const nextEnd = cursorEndDate;
      const nextStart = subMonths(nextEnd, 2);
      const startStr = format(nextStart, 'yyyy-MM-dd');
      const endStr = format(nextEnd, 'yyyy-MM-dd');

      const { data, error } = await supabase
        .from("instant_invoices")
        .select("*, subtotal, discount, discount_remarks, companies(name)")
        .gte("invoice_date", startStr)
        .lt("invoice_date", endStr)
        .order("invoice_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (error) throw error;

      if (data && data.length > 0) {
        setHistory(prev => {
          const existingIds = new Set(prev.map(i => i.id));
          const newItems = data.filter(i => !existingIds.has(i.id));
          return [...prev, ...newItems];
        });
        loadProfilesForIds(data.map((i: any) => i.created_by));
      }

      setCursorEndDate(nextStart);

      if (earliestInvoiceDate && startStr <= earliestInvoiceDate) {
        setHasMoreHistory(false);
      }
    } catch (err: any) {
      console.error("Error loading more instant bills:", err);
    } finally {
      setLoadingMore(false);
    }
  }, [cursorEndDate, earliestInvoiceDate, hasMoreHistory, loadingMore, dateFilterPreset, supabase, loadProfilesForIds]);

  // Infinite Scroll Observer
  useEffect(() => {
    if (activeTab !== "history" || dateFilterPreset !== "loaded" || !hasMoreHistory || loadingMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMoreHistory();
        }
      },
      { threshold: 0.1 }
    );
    const target = observerTarget.current;
    if (target) observer.observe(target);
    return () => {
      if (target) observer.unobserve(target);
    };
  }, [activeTab, dateFilterPreset, hasMoreHistory, loadingMore, loadMoreHistory]);

  // Fetch all if user selects 'all_time' filter
  useEffect(() => {
    if (dateFilterPreset === "all_time" && hasMoreHistory) {
      const fetchAll = async () => {
        setLoadingMore(true);
        const { data } = await supabase
          .from("instant_invoices")
          .select("*, subtotal, discount, discount_remarks, companies(name)")
          .order("invoice_date", { ascending: false })
          .order("created_at", { ascending: false });
        if (data) {
          setHistory(data);
          loadProfilesForIds(data.map((i: any) => i.created_by));
          setHasMoreHistory(false);
        }
        setLoadingMore(false);
      };
      fetchAll();
    }
  }, [dateFilterPreset, hasMoreHistory, supabase, loadProfilesForIds]);

  useEffect(() => {
    if (activeTab === "history") fetchHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // ── Units & Combobox Options ───────────────────────────────────────────────
  const companyNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    companies.forEach((c) => { map[c.id] = c.name; });
    return map;
  }, [companies]);

  const units = useMemo(() => {
    if (clientType !== "registered" || !selectedCompanyId) return [];
    const cid = parseInt(selectedCompanyId);
    return allUnits.filter((u) => u.company_id === cid);
  }, [allUnits, selectedCompanyId, clientType]);

  const companyOptions: ComboboxOption[] = useMemo(
    () => companies.map((c) => ({
      id: c.id.toString(),
      label: c.name,
      searchText: c.name,
      isSelected: selectedCompanyId === c.id.toString(),
    })),
    [companies, selectedCompanyId]
  );

  const unitOptions: ComboboxOption[] = useMemo(() => {
    const pool = selectedCompanyId
      ? allUnits.filter((u) => u.company_id.toString() === selectedCompanyId)
      : allUnits;

    return pool.map((u) => {
      const compName = companyNameMap[u.company_id] || "";
      return {
        id: u.id.toString(),
        label: `Unit ${u.unit_number}`,
        subLabel: u.building_name || undefined,
        badge: !selectedCompanyId && compName ? compName : undefined,
        searchText: `${u.unit_number} Unit ${u.unit_number} ${u.building_name || ""} ${compName}`,
        isSelected: selectedUnitIds.includes(u.id),
      };
    });
  }, [allUnits, selectedCompanyId, companyNameMap, selectedUnitIds]);

  const unitComboboxDisplay = useMemo(() => {
    if (selectedUnitIds.length === 0) return "";
    const focusUnit = allUnits.find((u) => u.id === activeUnitTab) ?? allUnits.find((u) => u.id === selectedUnitIds[0]);
    const label = formatUnitLabel(focusUnit, activeUnitTab || selectedUnitIds[0]);
    return selectedUnitIds.length > 1 ? `${label} (+${selectedUnitIds.length - 1} more)` : label;
  }, [selectedUnitIds, activeUnitTab, allUnits]);

  const hasUnitItems = useMemo(
    () => selectedUnitIds.some((uid) => (itemsByUnit[uid] || []).length > 0),
    [selectedUnitIds, itemsByUnit]
  );

  // ── Client / Company / Unit Handlers ───────────────────────────────────────
  const handleClientTypeChange = (nextType: "registered" | "walk_in") => {
    if (nextType === clientType) return;
    setClientType(nextType);
    setSelectedCompanyId("");
    setSelectedUnitIds([]);
    setItemsByUnit({ 0: [] });
    setActiveUnitTab(0);
  };

  const handleCompanySelect = (companyId: string) => {
    if (companyId === selectedCompanyId) return;
    if (selectedCompanyId && hasUnitItems) {
      const msg = companyId
        ? "Changing the company will clear your current selected units and items. Continue?"
        : "Clearing the company will clear your current selected units and items. Continue?";
      if (!window.confirm(msg)) return;
    }
    setSelectedCompanyId(companyId);
    setSelectedUnitIds([]);
    setItemsByUnit({ 0: [] });
    setActiveUnitTab(0);
  };

  const handleUnitComboboxSelect = (unitIdStr: string) => {
    const unit = allUnits.find((u) => u.id.toString() === unitIdStr);
    if (!unit) return;

    const unitCompanyIdStr = unit.company_id.toString();

    if (!selectedCompanyId) {
      // No company chosen yet: auto-fill company and select this unit immediately
      setSelectedCompanyId(unitCompanyIdStr);
      setSelectedUnitIds([unit.id]);
      setItemsByUnit({ [unit.id]: [] });
      setActiveUnitTab(unit.id);
      return;
    }

    if (selectedCompanyId !== unitCompanyIdStr) {
      if (hasUnitItems && !window.confirm("This unit belongs to a different company. Switch company and clear current items?")) {
        return;
      }
      setSelectedCompanyId(unitCompanyIdStr);
      setSelectedUnitIds([unit.id]);
      setItemsByUnit({ [unit.id]: [] });
      setActiveUnitTab(unit.id);
      return;
    }

    // Same company already selected: add unit if new, or focus its tab if already added
    if (selectedUnitIds.includes(unit.id)) {
      setActiveUnitTab(unit.id);
    } else {
      setSelectedUnitIds((prev) => [...prev, unit.id]);
      setItemsByUnit((prev) => ({ ...prev, [unit.id]: prev[unit.id] ?? [] }));
      setActiveUnitTab(unit.id);
    }
  };

  const handleUnitComboboxClear = () => {
    if (selectedUnitIds.length === 0) return;
    if (hasUnitItems && !window.confirm("Clear all selected units and their items?")) {
      return;
    }
    setSelectedUnitIds([]);
    setItemsByUnit({ 0: [] });
    setActiveUnitTab(0);
  };

  // ── Toggle unit selection ──────────────────────────────────────────────────
  const toggleUnit = (unitId: number) => {
    setSelectedUnitIds((prev) => {
      if (prev.includes(unitId)) {
        // Remove unit — also remove its items
        const next = prev.filter((id) => id !== unitId);
        setItemsByUnit((ib) => {
          const updated = { ...ib };
          delete updated[unitId];
          return updated;
        });
        // Switch active tab to first remaining unit or 0
        if (activeUnitTab === unitId) setActiveUnitTab(next[0] ?? 0);
        return next;
      } else {
        const next = [...prev, unitId];
        setItemsByUnit((ib) => ({ ...ib, [unitId]: ib[unitId] ?? [] }));
        setActiveUnitTab(unitId);
        return next;
      }
    });
  };

  // ── Determine which unit id is "active" for item editing ──────────────────
  // Walk-in uses key 0; registered with units uses selectedUnitIds
  const activeKey: number = clientType === "registered" && selectedUnitIds.length > 0 ? activeUnitTab : 0;
  const currentItems: InvoiceItem[] = itemsByUnit[activeKey] ?? [];

  const setCurrentItems = (items: InvoiceItem[] | ((prev: InvoiceItem[]) => InvoiceItem[])) => {
    setItemsByUnit((prev) => ({
      ...prev,
      [activeKey]: typeof items === "function" ? items(prev[activeKey] ?? []) : items,
    }));
  };

  // ── Item handlers ──────────────────────────────────────────────────────────
  const handleAddItem = (type: "inventory" | "custom") => {
    setCurrentItems((prev) => [...prev, { id: crypto.randomUUID(), type, description: "", quantity: 1, unit_price: 0, total_price: 0 }]);
  };

  const handleRemoveItem = (id: string) => {
    setCurrentItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleItemChange = (id: string, field: keyof InvoiceItem, value: any) => {
    setCurrentItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };

        if (field === "equipment_id" && item.type === "inventory") {
          const eq = inventory.find((i) => i.id.toString() === value.toString());
          if (eq) { updated.description = eq.item_name; updated.unit_price = Number(eq.base_price || 0); }
        }

        if (field === "quantity" && item.type === "inventory" && updated.equipment_id) {
          const eq = inventory.find((i) => i.id.toString() === updated.equipment_id?.toString());
          if (eq && Number(value) > eq.current_stock) {
            toast.error(`Only ${eq.current_stock} left in stock!`);
            updated.quantity = eq.current_stock;
          }
        }

        if (field === "quantity" || field === "unit_price") {
          updated.total_price = Number(updated.quantity) * Number(updated.unit_price);
        }
        return updated;
      })
    );
  };

  // ── Totals ─────────────────────────────────────────────────────────────────
  // Sum across ALL units
  const allItems: InvoiceItem[] = useMemo(
    () => Object.values(itemsByUnit).flat(),
    [itemsByUnit]
  );
  const subtotal = useMemo(() => allItems.reduce((s, i) => s + i.total_price, 0), [allItems]);
  const discountValue = useMemo(() => {
    if (discountMode === 'percent') {
      const p = parseFloat(discountPercent || "0");
      return (!p || p <= 0 || p > 100) ? 0 : (subtotal * p) / 100;
    }
    return (!discount || discount < 0 || discount > subtotal) ? 0 : discount;
  }, [subtotal, discount, discountPercent, discountMode]);
  const totalAmount = subtotal - discountValue;

  // ── Validation ─────────────────────────────────────────────────────────────
  const validate = (): boolean => {
    if (allItems.length === 0) { toast.error("Please add at least one item."); return false; }
    if (allItems.some((i) => !i.description?.trim())) { toast.error("All items must have a description."); return false; }
    if (clientType === "registered" && !selectedCompanyId) { toast.error("Select a registered client."); return false; }
    if (clientType === "registered" && selectedUnitIds.length === 0) { toast.error("Select at least one unit."); return false; }
    if (clientType === "walk_in" && !walkInName.trim()) { toast.error("Enter customer name."); return false; }
    return true;
  };

  // ── Generate Invoice ───────────────────────────────────────────────────────
  const handleGenerateInvoice = async () => {
    if (!validate()) return;
    setSaving(true);

    try {
      setSaveProgress("Saving invoice to database...");

      // Build items payload — attach unit info for registered clients
      const itemsPayload = clientType === "registered" && selectedUnitIds.length > 0
        ? selectedUnitIds.flatMap((uid) =>
            (itemsByUnit[uid] || []).map((item) => {
              const unit = allUnits.find((u) => u.id === uid);
              return {
                ...item,
                unit_id: uid,
                unit_label: formatUnitLabel(unit, uid),
              };
            })
          )
        : allItems;

      const customerDispName =
        clientType === "registered"
          ? companies.find((c) => c.id === parseInt(selectedCompanyId))?.name
          : walkInName;

      const { data: { user } } = await supabase.auth.getUser();
      const payload = {
        invoice_no: invoiceNo,
        invoice_date: invoiceDate,
        client_type: clientType,
        company_id: clientType === "registered" ? parseInt(selectedCompanyId) : null,
        customer_name: clientType === "walk_in" ? walkInName : null,
        items: itemsPayload,
        subtotal,
        discount: discountValue,
        discount_remarks: discountRemarks,
        total_amount: totalAmount,
        is_paid: isPaid,
        merged_into_monthly: false,
        created_by: user?.id || null,
      };

      const { data: invoiceDataDB, error } = await supabase.from("instant_invoices").insert([payload]).select().single();
      if (error) throw new Error("Database Save Error: " + error.message);

      setSaveProgress("Updating inventory ledger...");

      for (const item of allItems) {
        if (item.type === "inventory" && item.equipment_id) {
          const eq = inventory.find((i) => i.id.toString() === item.equipment_id?.toString());
          if (eq) {
            const newQty = eq.current_stock - item.quantity;
            const { error: eqErr } = await supabase.from("equipment_master").update({ current_stock: newQty }).eq("id", eq.id);
            if (eqErr) throw new Error(`Stock Update Failed: ${eqErr.message}`);
            const { error: ledgerErr } = await supabase.from("inventory_transaction_logs").insert([{
              equipment_id: eq.id,
              transaction_type: "out",
              quantity: item.quantity,
              reference_type: "sold",
              balance_after: newQty,
              remarks: `Sold via Instant POS (Invoice: ${invoiceNo})`,
            }]);
            if (ledgerErr) throw new Error(`Ledger Update Failed: ${ledgerErr.message}`);
          }
        }
      }

      setSaveProgress("Generating PDF document...");

      const invoiceData = {
        invoiceNo,
        invoice_date: invoiceDate,
        invoiceDate,
        date: invoiceDate,
        customerName: customerDispName || "Walk-In Customer",
        // Pass grouped unit items for PDF rendering
        unitGroups: clientType === "registered" && selectedUnitIds.length > 0
          ? selectedUnitIds.map((uid) => {
              const unit = allUnits.find((u) => u.id === uid);
              return {
                unitLabel: formatUnitLabel(unit, uid),
                items: itemsByUnit[uid] || [],
              };
            })
          : [{ unitLabel: null, items: allItems }],
        subtotal,
        discountPercent: discountValue > 0 && subtotal > 0 ? Number(((discountValue / subtotal) * 100).toFixed(1)) : 0,
        discountValue,
        discountRemarks,
        finalTotal: totalAmount,
        bankDetails,
      };

      const blob = await pdf(<InstantInvoiceDocument data={invoiceData} />).toBlob();
      const file = new File([blob], `${invoiceNo.replace(/\//g, "-")}.pdf`, { type: "application/pdf" });

      setSaveProgress("Uploading to secure cloud...");

      const { signature, timestamp, apiKey, cloudName, folderPath } =
        await getInstantInvoiceUploadSignature(customerDispName || "WalkIn", invoiceNo);

      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", apiKey!);
      formData.append("timestamp", timestamp.toString());
      formData.append("signature", signature);
      formData.append("folder", folderPath);
      formData.append("public_id", invoiceNo.replace(/\//g, "-"));

      const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(`Cloud Upload Failed: ${uploadData.error?.message || "Unknown"}`);

      if (uploadData.secure_url) {
        await supabase.from("instant_invoices").update({ pdf_url: uploadData.secure_url }).eq("id", invoiceDataDB.id);
      }

      toast.success("Instant Invoice Recorded & PDF Generated!", { duration: 4000 });

      // Reset form
      setItemsByUnit({ 0: [] });
      setSelectedUnitIds([]);
      setActiveUnitTab(0);
      setDiscount(0); setDiscountMode('manual'); setDiscountPercent(""); setDiscountRemarks("");
      setIsPaid(false);
      setInvoiceDate(format(new Date(), "yyyy-MM-dd"));
      generateInvoiceNo();
      if (clientType === "walk_in") setWalkInName("");
      fetchInventory();
      setActiveTab("history"); // Navigate to history using parent prop action
    } catch (err: any) {
      toast.error(err.message || "An unexpected error occurred.", { duration: 5000 });
    } finally {
      setSaving(false);
      setSaveProgress("");
    }
  };

  // ── Mark as Paid ───────────────────────────────────────────────────────────
  const handleMarkAsPaid = async (id: string) => {
    const { error } = await supabase.from("instant_invoices").update({ is_paid: true, payment_date: new Date().toISOString() }).eq("id", id);
    if (!error) { toast.success("Invoice marked as Paid!"); setHistory((prev) => prev.map((inv) => inv.id === id ? { ...inv, is_paid: true } : inv)); }
    else toast.error("Failed to update status.");
  };

  // ── Mark as Unpaid ─────────────────────────────────────────────────────────
  const handleMarkAsUnpaid = async (id: string) => {
    const { error } = await supabase.from("instant_invoices").update({ is_paid: false, payment_date: null }).eq("id", id);
    if (!error) { toast.success("Invoice marked as Unpaid."); setHistory((prev) => prev.map((inv) => inv.id === id ? { ...inv, is_paid: false } : inv)); }
    else toast.error("Failed to update status.");
  };

  // ── Delete ─────────────────────────────────────────────────────────────────
  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result = await deleteInstantInvoice(deleteTarget.id);
      if (!result.success) { toast.error(result.error || "Delete failed."); return; }
      setHistory((prev) => prev.filter((inv) => inv.id !== deleteTarget.id));
      toast.success("Invoice deleted.");
      setDeleteTarget(null);
    } catch (err: any) { toast.error("Error: " + err.message); }
    finally { setDeleting(false); }
  };


  // ── Filtered History ───────────────────────────────────────────────────────
  const filteredHistory = useMemo(() => {
    let list = [...history];

    // 1. Text Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((inv: any) => {
        const name = inv.client_type === "registered" ? inv.companies?.name : inv.customer_name;
        return (
          inv.invoice_no?.toLowerCase().includes(q) ||
          name?.toLowerCase().includes(q) ||
          inv.total_amount?.toString().includes(q) ||
          format(new Date(inv.invoice_date || inv.created_at), "dd MMM yyyy").toLowerCase().includes(q)
        );
      });
    }

    // 2. Status Filter
    if (statusFilter === 'paid') {
      list = list.filter(i => (i.merged_into_monthly ? monthlyInvoices.find(m => m.instant_invoice_ids?.includes(i.id))?.is_paid : i.is_paid));
    } else if (statusFilter === 'unpaid') {
      list = list.filter(i => (i.merged_into_monthly ? !monthlyInvoices.find(m => m.instant_invoice_ids?.includes(i.id))?.is_paid : !i.is_paid));
    } else if (statusFilter === 'merged') {
      list = list.filter(i => i.merged_into_monthly);
    }

    // 3. Client Filter
    if (clientFilter === 'walk_in') {
      list = list.filter(i => i.client_type === 'walk_in');
    } else if (clientFilter !== 'all') {
      list = list.filter(i => i.company_id?.toString() === clientFilter);
    }

    // 4. Date Range Filter
    if (dateFilterPreset === 'this_month') {
      const start = format(startOfMonth(new Date()), 'yyyy-MM-dd');
      const end = format(endOfMonth(new Date()), 'yyyy-MM-dd');
      list = list.filter(i => {
        const d = i.invoice_date || format(parseISO(i.created_at), 'yyyy-MM-dd');
        return d >= start && d <= end;
      });
    } else if (dateFilterPreset === 'prev_month') {
      const prev = subMonths(new Date(), 1);
      const start = format(startOfMonth(prev), 'yyyy-MM-dd');
      const end = format(endOfMonth(prev), 'yyyy-MM-dd');
      list = list.filter(i => {
        const d = i.invoice_date || format(parseISO(i.created_at), 'yyyy-MM-dd');
        return d >= start && d <= end;
      });
    } else if (dateFilterPreset === 'custom') {
      if (customFilterStart) {
        list = list.filter(i => (i.invoice_date || format(parseISO(i.created_at), 'yyyy-MM-dd')) >= customFilterStart);
      }
      if (customFilterEnd) {
        list = list.filter(i => (i.invoice_date || format(parseISO(i.created_at), 'yyyy-MM-dd')) <= customFilterEnd);
      }
    }

    // 5. Sorting
    list.sort((a, b) => {
      const dateA = new Date(a.invoice_date || a.created_at).getTime();
      const dateB = new Date(b.invoice_date || b.created_at).getTime();
      if (sortBy === 'newest') return dateB - dateA;
      if (sortBy === 'oldest') return dateA - dateB;
      if (sortBy === 'amount_high') return Number(b.total_amount) - Number(a.total_amount);
      if (sortBy === 'amount_low') return Number(a.total_amount) - Number(b.total_amount);
      return dateB - dateA;
    });

    return list;
  }, [history, searchQuery, statusFilter, clientFilter, dateFilterPreset, customFilterStart, customFilterEnd, sortBy, monthlyInvoices]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'all') count++;
    if (clientFilter !== 'all') count++;
    if (dateFilterPreset !== 'loaded') count++;
    if (sortBy !== 'newest') count++;
    return count;
  }, [statusFilter, clientFilter, dateFilterPreset, sortBy]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setStatusFilter('all');
    setClientFilter('all');
    setDateFilterPreset('loaded');
    setCustomFilterStart("");
    setCustomFilterEnd("");
    setSortBy('newest');
  };

  const groupedHistory = useMemo(() => {
    const groups: Record<string, any[]> = {};
    filteredHistory.forEach(inv => {
      const d = inv.invoice_date || format(parseISO(inv.created_at), "yyyy-MM-dd");
      if (!groups[d]) groups[d] = [];
      groups[d].push(inv);
    });
    return {
      groups,
      sortedDates: Object.keys(groups).sort((a, b) => new Date(b).getTime() - new Date(a).getTime()),
    };
  }, [filteredHistory]);

  // ─────────────────────────────────────────────────────────────────────────
  // Registered client has units selected?
  const hasUnitMode = clientType === "registered" && selectedUnitIds.length > 0;

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">

      {/* Delete Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <DeleteConfirmModal
            invoice={deleteTarget}
            onConfirm={handleDeleteConfirm}
            onCancel={() => !deleting && setDeleteTarget(null)}
            loading={deleting}
          />
        )}
      </AnimatePresence>

      {/* ── CREATE TAB ── */}
      <AnimatePresence mode="wait">
      {activeTab === "create" && (
        <motion.div key="inst-create" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">

          {/* ── LEFT COLUMN: Bill Builder ── xl:col-span-9 */}
          <div className="xl:col-span-9 space-y-5">

            {/* ── Invoice header card ── */}
            <div className="bg-white dark:bg-[#0c1427] rounded-2xl p-5 border border-gray-200 dark:border-slate-800 shadow-sm">
              {/* Row 1: Invoice Number + Date + Customer Type Toggle */}
              <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-gray-100 dark:border-slate-800/80">
                <div className="flex flex-wrap items-end gap-5">
                  {/* Invoice number */}
                  <div className="shrink-0">
                    <p className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest mb-2">Invoice Number</p>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-black text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-4 py-2 rounded-xl border border-indigo-100 dark:border-indigo-900/50 tracking-wider">{invoiceNo}</span>
                      <button onClick={generateInvoiceNo} className="p-2 text-gray-400 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 bg-gray-50 dark:bg-[#090d1a] hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-xl border border-gray-100 dark:border-slate-800 transition-colors" title="Refresh">
                        <RefreshCw size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Invoice date */}
                  <div className="shrink-0">
                    <p className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest mb-2 flex items-center justify-between">
                      <span>Invoice Date</span>
                      <span className="text-[9px] text-indigo-600 dark:text-indigo-400 font-bold lowercase ml-1">(official)</span>
                    </p>
                    <input
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="p-2.5 bg-indigo-50/50 dark:bg-[#070b14] border border-indigo-200 dark:border-slate-700 rounded-xl text-xs font-black text-gray-900 dark:text-white outline-none focus:border-indigo-400 shadow-sm"
                    />
                  </div>
                </div>

                {/* Customer Type Switch */}
                <div className="w-full sm:w-auto">
                  <p className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest mb-2">Customer Type</p>
                  <div className="flex bg-gray-50 dark:bg-[#090d1a] p-1 rounded-xl border border-gray-200 dark:border-slate-800">
                    <button type="button" onClick={() => handleClientTypeChange("walk_in")} className={`flex-1 sm:flex-initial whitespace-nowrap py-2 px-4 text-xs font-black rounded-lg transition-all cursor-pointer ${clientType === "walk_in" ? "bg-white dark:bg-[#0c1427] text-indigo-600 dark:text-indigo-400 shadow-sm" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200"}`}>Walk-in / Cash</button>
                    <button type="button" onClick={() => handleClientTypeChange("registered")} className={`flex-1 sm:flex-initial whitespace-nowrap py-2 px-4 text-xs font-black rounded-lg transition-all cursor-pointer ${clientType === "registered" ? "bg-white dark:bg-[#0c1427] text-indigo-600 dark:text-indigo-400 shadow-sm" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200"}`}>Registered Client</button>
                  </div>
                </div>
              </div>

              {/* Row 2: Full-width Customer & Unit Selection */}
              <div className="pt-5">
                {clientType === "walk_in" ? (
                  <div className="max-w-md">
                    <p className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest mb-1.5">Customer Name</p>
                    <div className="relative">
                      <UserCircle className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={16} />
                      <input type="text" placeholder="Enter customer name..." value={walkInName} onChange={(e) => setWalkInName(e.target.value)}
                        className="w-full pl-9 pr-4 py-3 bg-white dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl outline-none focus:border-indigo-400 text-sm font-black text-gray-900 dark:text-white shadow-sm placeholder:text-gray-400 dark:placeholder:text-slate-500" />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4 w-full">
                    {/* 50% / 50% Company & Unit Searchable Comboboxes across full card width */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                      <div>
                        <p className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest mb-1.5">Company</p>
                        <SearchableCombobox
                          options={companyOptions}
                          value={selectedCompanyId}
                          onSelect={handleCompanySelect}
                          onClear={() => handleCompanySelect("")}
                          placeholder="Search company..."
                          icon={<Building2 size={16} />}
                          emptyMessage="No matching companies found"
                          dropdownMinWidth={420}
                          preferredAlign="left"
                        />
                      </div>

                      <div>
                        <p className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest mb-1.5 flex items-center justify-between">
                          <span>Unit</span>
                          {!selectedCompanyId && (
                            <span className="text-[9px] font-bold text-indigo-500 dark:text-indigo-400 normal-case">
                              Auto-fills company
                            </span>
                          )}
                        </p>
                        <SearchableCombobox
                          options={unitOptions}
                          value={activeUnitTab ? activeUnitTab.toString() : (selectedUnitIds[0]?.toString() ?? "")}
                          displayValueOverride={unitComboboxDisplay}
                          onSelect={handleUnitComboboxSelect}
                          onClear={selectedUnitIds.length > 0 ? handleUnitComboboxClear : undefined}
                          placeholder={selectedCompanyId ? "Search or add unit..." : "Search any unit..."}
                          icon={<Home size={16} />}
                          emptyMessage={selectedCompanyId ? "No units found for this company" : "No matching units found"}
                          dropdownMinWidth={480}
                          preferredAlign="right"
                        />
                      </div>
                    </div>

                    {/* Full-width unit chips — quick multi-unit toggle shown after company selected */}
                    {selectedCompanyId && units.length > 0 && (
                      <div className="w-full pt-1">
                        <p className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest mb-2">Select Units ({units.length})</p>
                        <div className="flex flex-wrap gap-2">
                          {units.map((unit) => {
                            const selected = selectedUnitIds.includes(unit.id);
                            return (
                              <button
                                key={unit.id}
                                type="button"
                                onClick={() => toggleUnit(unit.id)}
                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${selected ? "bg-indigo-600 text-white border-indigo-600 shadow-md" : "bg-gray-50 dark:bg-[#090d1a] text-gray-700 dark:text-slate-300 border-gray-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-600"}`}
                              >
                                <Home size={11} />
                                Unit {unit.unit_number}
                                {unit.building_name && <span className="opacity-70">· {unit.building_name}</span>}
                                {selected && <X size={11} />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedCompanyId && units.length === 0 && (
                      <p className="text-xs font-bold text-gray-400 dark:text-slate-500">No units found for this company.</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* ── Items section ── */}
            <div className="bg-white dark:bg-[#0c1427] rounded-2xl border border-gray-200 dark:border-slate-800 shadow-sm overflow-hidden">

              {/* Unit tabs (registered + units selected) */}
              {hasUnitMode && (
                <div className="flex gap-1 p-3 bg-gray-50 dark:bg-[#090d1a] border-b border-gray-100 dark:border-slate-800 overflow-x-auto">
                  {selectedUnitIds.map((uid) => {
                    const unit = allUnits.find((u) => u.id === uid);
                    const unitItemCount = (itemsByUnit[uid] || []).length;
                    return (
                      <button
                        key={uid}
                        onClick={() => setActiveUnitTab(uid)}
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all border ${activeUnitTab === uid ? "bg-indigo-600 text-white border-indigo-600 shadow" : "bg-white dark:bg-[#0c1427] text-gray-600 dark:text-slate-300 border-gray-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-600"}`}
                      >
                        <Home size={12} /> Unit {unit?.unit_number ?? uid}
                        {unitItemCount > 0 && (
                          <span className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-black ${activeUnitTab === uid ? "bg-white/20 text-white" : "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"}`}>
                            {unitItemCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Items toolbar */}
              <div className="px-5 py-4 border-b border-gray-100 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-gray-50/40 dark:bg-[#090d1a]/50">
                <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                  <ShoppingCart size={18} className="text-indigo-600 dark:text-indigo-400" />
                  {hasUnitMode
                    ? `Items for Unit ${allUnits.find((u) => u.id === activeUnitTab)?.unit_number ?? "—"}`
                    : "Items & Services"}
                </h3>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleAddItem("inventory")}
                    disabled={clientType === "registered" && selectedUnitIds.length === 0}
                    className="px-3 py-2 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-xl text-xs font-black transition-colors flex items-center gap-1.5 border border-indigo-200 dark:border-indigo-800/60 disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Layers size={14} /> Stock Item
                  </button>
                  <button
                    onClick={() => handleAddItem("custom")}
                    disabled={clientType === "registered" && selectedUnitIds.length === 0}
                    className="px-3 py-2 bg-gray-900 dark:bg-slate-800 text-white hover:bg-black dark:hover:bg-slate-700 rounded-xl text-xs font-black transition-colors flex items-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Plus size={14} /> Custom Service
                  </button>
                </div>
              </div>

              {/* Disabled state when registered but no unit selected */}
              {clientType === "registered" && selectedUnitIds.length === 0 ? (
                <div className="text-center py-12 px-6">
                  <Home size={40} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
                  <p className="text-sm font-bold text-gray-500 dark:text-slate-400">
                    {selectedCompanyId
                      ? "Select at least one unit above to start adding items."
                      : "Select a company or search for a unit above to start adding items."}
                  </p>
                </div>
              ) : (
                <div className="p-5 space-y-3">
                  {currentItems.length === 0 ? (
                    <div className="text-center py-10 border-2 border-dashed border-gray-100 dark:border-slate-800 rounded-2xl">
                      <Store size={40} className="mx-auto text-gray-300 dark:text-slate-600 mb-2" />
                      <p className="text-sm font-bold text-gray-500 dark:text-slate-400">No items yet. Add a stock item or custom service.</p>
                    </div>
                  ) : (
                    <AnimatePresence>
                      {currentItems.map((item) => (
                        <motion.div
                          key={item.id}
                          initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
                          className="flex flex-wrap xl:flex-nowrap items-end gap-3 p-4 bg-gray-50 dark:bg-[#090d1a] rounded-2xl border border-gray-200 dark:border-slate-800 group hover:border-indigo-200 dark:hover:border-indigo-800/60 hover:shadow-sm transition-all"
                        >
                          {/* Description */}
                          <div className="w-full xl:flex-1">
                            <label className="text-[9px] font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                              {item.type === "inventory" ? <><Layers size={9} /> Inventory Product</> : <><Tag size={9} /> Custom Description</>}
                            </label>
                            {item.type === "inventory" ? (
                              <select value={item.equipment_id || ""} onChange={(e) => handleItemChange(item.id, "equipment_id", e.target.value)}
                                className="w-full p-2.5 bg-white dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-sm font-black text-gray-900 dark:text-white outline-none focus:border-indigo-400 cursor-pointer">
                                <option value="">Select Product...</option>
                                {inventory.map((inv) => (
                                  <option key={inv.id} value={inv.id} disabled={inv.current_stock <= 0}>
                                    {inv.item_name} ({inv.current_stock > 0 ? `${inv.current_stock} left` : "Out of Stock"})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input type="text" placeholder="e.g. Sofa Deep Cleaning" value={item.description} onChange={(e) => handleItemChange(item.id, "description", e.target.value)}
                                className="w-full p-2.5 bg-white dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-sm font-black text-gray-900 dark:text-white outline-none focus:border-indigo-400 placeholder:text-gray-400 dark:placeholder:text-slate-500" />
                            )}
                          </div>
                          {/* Qty */}
                          <div className="w-24 shrink-0">
                            <label className="text-[9px] font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-1.5 block">Qty</label>
                            <input type="number" min="1" value={item.quantity} onChange={(e) => handleItemChange(item.id, "quantity", e.target.value)}
                              className="w-full p-2.5 bg-white dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-sm font-black text-gray-900 dark:text-white outline-none focus:border-indigo-400 text-center" />
                          </div>
                          {/* Rate */}
                          <div className="w-32 shrink-0">
                            <label className="text-[9px] font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-1.5 block">Rate (AED)</label>
                            <input type="number" min="0" step="0.01" value={item.unit_price} onChange={(e) => handleItemChange(item.id, "unit_price", e.target.value)}
                              className="w-full p-2.5 bg-white dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-sm font-black text-gray-900 dark:text-white outline-none focus:border-indigo-400 text-right" />
                          </div>
                          {/* Total */}
                          <div className="w-28 shrink-0 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 rounded-xl p-2.5 text-right">
                            <label className="text-[9px] font-black text-indigo-400 uppercase tracking-widest mb-0.5 block">Total</label>
                            <p className="text-sm font-black text-indigo-700 dark:text-indigo-300">{item.total_price.toFixed(2)}</p>
                          </div>
                          {/* Remove */}
                          <button onClick={() => handleRemoveItem(item.id)}
                            className="p-2.5 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors border border-transparent hover:border-red-100 dark:hover:border-rose-900/40 xl:opacity-0 xl:group-hover:opacity-100">
                            <Trash2 size={16} />
                          </button>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  )}
                </div>
              )}

              {/* Per-unit subtotals (if multi-unit mode) */}
              {hasUnitMode && selectedUnitIds.some((uid) => (itemsByUnit[uid] || []).length > 0) && (
                <div className="px-5 pb-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {selectedUnitIds.map((uid) => {
                    const unit = allUnits.find((u) => u.id === uid);
                    const unitTotal = (itemsByUnit[uid] || []).reduce((s, i) => s + i.total_price, 0);
                    if (unitTotal === 0) return null;
                    return (
                      <div key={uid} className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 rounded-xl px-3 py-2 flex justify-between items-center">
                        <span className="text-xs font-black text-indigo-700 dark:text-indigo-300">Unit {unit?.unit_number ?? uid}</span>
                        <span className="text-sm font-black text-indigo-900 dark:text-indigo-200">AED {unitTotal.toFixed(2)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ── RIGHT COLUMN: Summary + Bank ── xl:col-span-3 */}
          <div className="xl:col-span-3 space-y-5">

            {/* Bill Summary */}
            <div className="bg-gray-900 rounded-2xl p-6 shadow-xl text-white relative overflow-hidden">
              <div className="absolute top-0 right-0 w-28 h-28 bg-indigo-500/20 rounded-full blur-2xl" />
              <h3 className="text-lg font-black flex items-center gap-2 mb-5">
                <Receipt size={18} className="text-indigo-400" /> Bill Summary
              </h3>
                <div className="space-y-3 mb-6 text-sm">
                  <div className="flex justify-between text-gray-300">
                    <span>Subtotal</span>
                    <span className="font-bold text-white">AED {subtotal.toFixed(2)}</span>
                  </div>
                  {/* Discount section */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-300 text-xs font-bold">Discount</span>
                      {/* Mode toggle */}
                      <div className="flex gap-1 bg-white/10 p-0.5 rounded-lg">
                        <button type="button" onClick={() => { setDiscountMode('manual'); setDiscountPercent(""); }} className={`px-2 py-1 text-[9px] font-black rounded-md transition-all ${discountMode === 'manual' ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white'}`}>AED</button>
                        <button type="button" onClick={() => { setDiscountMode('percent'); setDiscount(0); }} className={`px-2 py-1 text-[9px] font-black rounded-md transition-all ${discountMode === 'percent' ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white'}`}>%</button>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {discountMode === 'manual' ? (
                        <input type="number" min="0" value={discount} onChange={(e) => setDiscount(Number(e.target.value))}
                          className="flex-1 bg-white/10 border border-white/20 rounded-lg px-3 py-1.5 text-right text-white font-black outline-none focus:border-indigo-400" placeholder="0.00" />
                      ) : (
                        <div className="flex-1 flex items-center bg-white/10 border border-white/20 rounded-lg px-3 py-1.5 focus-within:border-indigo-400">
                          <input type="number" min="0" max="100" step="0.5" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)}
                            className="flex-1 bg-transparent text-right text-white font-black outline-none" placeholder="0" />
                          <span className="text-gray-400 font-black ml-1">%</span>
                        </div>
                      )}
                      {discountValue > 0 && (
                        <span className="text-amber-400 font-black text-xs shrink-0">- AED {discountValue.toFixed(2)}</span>
                      )}
                    </div>
                    {/* Remarks */}
                    <input type="text" value={discountRemarks} onChange={e => setDiscountRemarks(e.target.value)}
                      placeholder="Discount reason (optional)"
                      className="w-full bg-white/10 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-300 outline-none focus:border-indigo-400 placeholder:text-gray-500 transition-colors" />
                  </div>
                  <div className="h-px bg-white/10" />
                  <div className="flex justify-between items-end bg-white/5 p-4 rounded-2xl border border-white/10">
                    <span className="text-[10px] font-black uppercase tracking-widest text-indigo-300">Net Total</span>
                    <span className="text-2xl font-black text-emerald-400">AED {totalAmount.toFixed(2)}</span>
                  </div>
                </div>

              <label className="flex items-center gap-3 p-3.5 bg-white/10 border border-white/20 rounded-xl cursor-pointer hover:bg-white/20 transition-colors mb-5">
                <input type="checkbox" checked={isPaid} onChange={(e) => setIsPaid(e.target.checked)} className="hidden" />
                <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${isPaid ? "bg-emerald-500 border-emerald-500 text-white" : "border-gray-400 text-transparent"}`}>
                  <CheckCircle2 size={13} strokeWidth={3} />
                </div>
                <div className="select-none">
                  <p className="text-sm font-black text-white leading-none">Payment Received</p>
                  <p className="text-[10px] text-gray-400 mt-0.5">Mark as paid instantly</p>
                </div>
              </label>

              <button onClick={handleGenerateInvoice} disabled={saving}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-black rounded-xl transition-all shadow-lg shadow-indigo-500/30 flex items-center justify-center gap-2 disabled:opacity-70 active:scale-95 text-sm cursor-pointer">
                {saving
                  ? <DotsLoader size="xs" variant="white" label={saveProgress} />
                  : <><ArrowRight size={16} /> Generate Bill & PDF</>
                }
              </button>
            </div>

            {/* Bank Details */}
            <div className="bg-white dark:bg-[#0c1427] rounded-2xl border border-gray-200 dark:border-slate-800 p-5 shadow-sm">
              <h3 className="text-xs font-black text-gray-800 dark:text-slate-200 flex items-center gap-2 mb-4 uppercase tracking-widest">
                <Banknote size={14} className="text-indigo-600 dark:text-indigo-400" /> Bank Details
              </h3>
              <div className="space-y-2.5">
                {[
                  { label: "Bank Name", key: "bankName" },
                  { label: "Account Name", key: "accountName" },
                  { label: "Account Number", key: "accountNumber" },
                  { label: "IBAN", key: "iban" },
                  { label: "SWIFT Code", key: "swift" },
                  { label: "Routing No", key: "routingNo" },
                ].map(({ label, key }) => (
                  <div key={key}>
                    <label className="text-[9px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest block mb-1">{label}</label>
                    <input type="text" value={(bankDetails as any)[key]} onChange={(e) => setBankDetails({ ...bankDetails, [key]: e.target.value })}
                      className="w-full p-2.5 bg-gray-50 dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-black text-gray-900 dark:text-white outline-none focus:border-indigo-400" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        </motion.div>
      )}

      {/* ── HISTORY TAB ── */}
      {activeTab === "history" && (
        <motion.div key="inst-history" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
        <div>
          {/* Header & Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-black text-gray-900 dark:text-white">Instant POS History</h2>
              <p className="text-sm font-bold text-gray-500 dark:text-slate-400 mt-1">View past bills, download PDFs, and manage payments.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAdvancedFilters(prev => !prev)}
                className={`px-4 py-2.5 rounded-xl font-black text-xs transition-all border flex items-center gap-2 shadow-sm ${
                  showAdvancedFilters || activeFilterCount > 0
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                    : 'bg-white dark:bg-[#0c1427] border-gray-200 dark:border-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800/80'
                }`}
              >
                <SlidersHorizontal size={14} />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="w-4 h-4 bg-indigo-600 text-white rounded-full text-[9px] flex items-center justify-center font-black">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setIsExportModalOpen(true)}
                className="px-4 py-2.5 bg-gray-900 hover:bg-black text-white rounded-xl font-black text-xs transition-all shadow-md active:scale-95 flex items-center gap-2"
              >
                <Download size={14} />
                <span>Export Bills</span>
              </button>

              <div className="px-4 py-2.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 rounded-xl font-black text-xs border border-indigo-100 dark:border-indigo-900/50 flex items-center gap-1.5 shrink-0">
                <FileText size={14} /> {filteredHistory.length} Bills
              </div>
            </div>
          </div>

          {/* Search bar */}
          <div className="mb-4 relative max-w-xl">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={18} />
            <input
              type="text"
              placeholder="Search by Invoice No, Customer, Amount or Date..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full p-3.5 pl-12 bg-white dark:bg-[#0c1427] rounded-2xl border-2 border-gray-100 dark:border-slate-800 outline-none focus:border-indigo-500 font-bold text-gray-900 dark:text-white shadow-sm text-sm placeholder:text-gray-400 dark:placeholder:text-slate-500"
            />
          </div>

          {/* Advanced Filters Expandable Drawer */}
          <AnimatePresence>
            {showAdvancedFilters && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden mb-6"
              >
                <div className="p-5 bg-white dark:bg-[#0c1427] rounded-2xl border border-gray-200 dark:border-slate-800 shadow-sm space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-slate-800">
                    <p className="text-xs font-black text-gray-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                      <Filter size={14} className="text-indigo-600 dark:text-indigo-400" /> Advanced Filter Options
                    </p>
                    {activeFilterCount > 0 && (
                      <button
                        onClick={handleResetFilters}
                        className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:text-rose-700 flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw size={12} /> Reset All
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Status */}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest block mb-1.5">Payment Status</label>
                      <div className="flex bg-gray-50 dark:bg-[#090d1a] p-1 rounded-xl border border-gray-200 dark:border-slate-800">
                        {(['all', 'paid', 'unpaid', 'merged'] as const).map(s => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setStatusFilter(s)}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-black capitalize transition-all ${
                              statusFilter === s ? 'bg-white dark:bg-[#0c1427] text-indigo-700 dark:text-indigo-400 shadow-sm' : 'text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Customer / Client */}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest block mb-1.5">Client Type</label>
                      <select
                        value={clientFilter}
                        onChange={e => setClientFilter(e.target.value)}
                        className="w-full p-2 bg-gray-50 dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="all">All Clients</option>
                        <option value="walk_in">Walk-in Customers Only</option>
                        {companies.map(c => (
                          <option key={c.id} value={c.id.toString()}>{c.name}</option>
                        ))}
                      </select>
                    </div>

                    {/* Date Presets */}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest block mb-1.5">Date Range</label>
                      <select
                        value={dateFilterPreset}
                        onChange={e => setDateFilterPreset(e.target.value as any)}
                        className="w-full p-2 bg-gray-50 dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="loaded">Default (2 Months + Scroll)</option>
                        <option value="this_month">This Month</option>
                        <option value="prev_month">Previous Month</option>
                        <option value="all_time">All Time</option>
                        <option value="custom">Custom Date Range</option>
                      </select>
                    </div>

                    {/* Sorting */}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 dark:text-slate-400 uppercase tracking-widest block mb-1.5">Sort By</label>
                      <select
                        value={sortBy}
                        onChange={e => setSortBy(e.target.value as any)}
                        className="w-full p-2 bg-gray-50 dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold text-gray-900 dark:text-white outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="newest">Newest First</option>
                        <option value="oldest">Oldest First</option>
                        <option value="amount_high">Amount (High to Low)</option>
                        <option value="amount_low">Amount (Low to High)</option>
                      </select>
                    </div>
                  </div>

                  {/* Custom Date Pickers */}
                  {dateFilterPreset === 'custom' && (
                    <div className="grid grid-cols-2 gap-3 pt-2 max-w-md">
                      <div>
                        <label className="text-[9px] font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest block mb-1">From Date</label>
                        <input
                          type="date"
                          value={customFilterStart}
                          onChange={e => setCustomFilterStart(e.target.value)}
                          className="w-full p-2 bg-gray-50 dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold text-gray-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[9px] font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest block mb-1">To Date</label>
                        <input
                          type="date"
                          value={customFilterEnd}
                          onChange={e => setCustomFilterEnd(e.target.value)}
                          className="w-full p-2 bg-gray-50 dark:bg-[#070b14] border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold text-gray-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {loading ? (
            <TableSkeleton rows={6} columns={5} />
          ) : filteredHistory.length === 0 ? (
            <div className="text-center py-20 border-2 border-dashed border-gray-200 dark:border-slate-800 rounded-3xl">
              <Receipt size={48} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
              <p className="text-lg font-black text-gray-800 dark:text-slate-200">No instant bills found.</p>
              <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">Generate a quick bill to see it here.</p>
            </div>
          ) : (
            /* Timeline View grouped by Date */
            <div className="space-y-8">
              {groupedHistory.sortedDates.map(dateStr => (
                <div key={dateStr} className="space-y-3">
                  <h3 className="text-xs font-black text-gray-500 dark:text-slate-400 tracking-widest uppercase flex items-center gap-2 pl-1">
                    <Calendar size={14} /> {format(parseISO(dateStr), "dd MMM yyyy")}
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                    {groupedHistory.groups[dateStr].map((inv: any, idx: number) => {
                      // Find the monthly invoice this instant invoice is merged into (if any)
                      const mergedIntoMonthly = inv.merged_into_monthly
                        ? monthlyInvoices.find((mi: any) => mi.instant_invoice_ids?.includes(inv.id))
                        : null;
                      // If merged, paid status is driven by the monthly invoice's paid status
                      const effectivePaid = mergedIntoMonthly ? mergedIntoMonthly.is_paid : inv.is_paid;

                      return (
                        <motion.div
                          key={inv.id}
                          initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.2, delay: idx * 0.035 }}
                          className={`rounded-2xl border p-5 flex flex-col shadow-md hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 ${
                            mergedIntoMonthly
                              ? effectivePaid ? "border-gray-200 dark:border-slate-800 bg-white dark:bg-[#0c1427]" : "border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/30 dark:bg-emerald-950/20"
                              : effectivePaid ? "border-gray-200 dark:border-slate-800 bg-white dark:bg-[#0c1427]" : "border-amber-200 dark:border-amber-800/40 bg-amber-50/40 dark:bg-amber-950/20"
                          }`}
                        >
                          <div className="flex justify-between items-start mb-4">
                            <div>
                              <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg border border-indigo-100 dark:border-indigo-900/40 flex items-center gap-1">
                                <Calendar size={10} />
                                {format(parseISO(inv.invoice_date || inv.created_at), "dd MMM yyyy")}
                              </span>
                              {inv.created_at && (
                                <p className="text-[9px] font-medium text-gray-400 dark:text-slate-500 mt-1 pl-0.5">
                                  Created: {format(new Date(inv.created_at), "dd MMM yyyy, hh:mm a")}{inv.created_by && profilesMap[inv.created_by] ? ` by ${profilesMap[inv.created_by]}` : ""}
                                </p>
                              )}
                            </div>
                            {mergedIntoMonthly ? (
                              <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg border flex items-center gap-1 ${effectivePaid ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50" : "bg-teal-100 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-300 dark:border-teal-800/50"}`}>
                                {effectivePaid ? <><CheckCircle2 size={12} /> Paid</> : <><Layers size={12} /> Merged</>}
                              </span>
                            ) : (
                              <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg border flex items-center gap-1 ${effectivePaid ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50" : "bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800/50"}`}>
                                {effectivePaid ? <><CheckCircle2 size={12} /> Paid</> : <><AlertCircle size={12} /> Unpaid</>}
                              </span>
                            )}
                          </div>

                          <h4 className="text-base font-black text-gray-900 dark:text-white mb-0.5">{inv.invoice_no}</h4>
                          <p className="text-xs font-bold text-gray-500 dark:text-slate-400 flex items-center gap-1.5 mb-2">
                            {inv.client_type === "registered" ? <Building2 size={13} className="text-blue-500" /> : <UserCircle size={13} className="text-orange-500" />}
                            {inv.client_type === "registered" ? inv.companies?.name : inv.customer_name}
                          </p>

                          {/* Merged into monthly invoice info */}
                          {mergedIntoMonthly && (
                            <div className="mb-3 bg-teal-50 dark:bg-teal-950/30 border border-teal-100 dark:border-teal-900/40 rounded-xl px-3 py-2">
                              <p className="text-[9px] font-black text-teal-400 uppercase tracking-widest mb-0.5">Merged with Monthly</p>
                              <p className="text-[11px] font-black text-teal-700 dark:text-teal-200">{mergedIntoMonthly.invoice_no}</p>
                              {!effectivePaid && (
                                <p className="text-[9px] font-bold text-teal-400 dark:text-teal-300 mt-0.5">Paid when monthly invoice is paid</p>
                              )}
                            </div>
                          )}

                          <div className="mt-auto pt-4 border-t border-gray-100 dark:border-slate-800 flex items-end justify-between">
                            <div>
                              <p className="text-[9px] font-black text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-0.5">Net Total</p>
                              {Number(inv.discount || 0) > 0 && (
                                <p className="text-[9px] font-bold text-rose-400 flex items-center gap-1 mb-0.5">
                                  <span className="line-through text-gray-400 dark:text-slate-500">AED {Number(inv.subtotal || inv.total_amount).toFixed(2)}</span>
                                  <span className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 px-1 rounded font-black text-[8px]">-{Number(inv.discount).toFixed(2)}</span>
                                </p>
                              )}
                              <p className="text-xl font-black text-indigo-700 dark:text-indigo-400">AED {Number(inv.total_amount).toFixed(2)}</p>
                              {inv.discount_remarks && (
                                <p className="text-[8px] font-bold text-gray-400 dark:text-slate-500 mt-0.5 max-w-[120px] leading-tight">{inv.discount_remarks}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {/* Mark paid — only for non-merged, unpaid invoices */}
                              {!mergedIntoMonthly && !effectivePaid && (
                                <button onClick={() => handleMarkAsPaid(inv.id)} className="p-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl transition-all shadow-sm active:scale-95" title="Mark as Paid">
                                  <CheckCircle2 size={17} />
                                </button>
                              )}
                              {/* Mark unpaid — only for non-merged, paid invoices */}
                              {!mergedIntoMonthly && effectivePaid && (
                                <button onClick={() => handleMarkAsUnpaid(inv.id)} className="p-2.5 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-500 text-amber-600 dark:text-amber-300 hover:text-white rounded-xl transition-colors border border-amber-200 dark:border-amber-800/50" title="Mark as Unpaid">
                                  <AlertCircle size={17} />
                                </button>
                              )}
                              {/* Delete — only non-merged, unpaid */}
                              {!mergedIntoMonthly && !effectivePaid && (
                                <button onClick={() => setDeleteTarget(inv)} className="p-2.5 bg-red-50 dark:bg-rose-950/40 hover:bg-red-600 text-red-600 dark:text-rose-400 hover:text-white rounded-xl transition-colors" title="Delete">
                                  <Trash2 size={17} />
                                </button>
                              )}
                              {inv.pdf_url ? (
                                <>
                                  <a href={`/api/pdf/${encodeURIComponent(inv.invoice_no)}`} target="_blank" rel="noreferrer" className="p-2.5 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white rounded-xl transition-colors" title="View PDF">
                                    <Eye size={17} />
                                  </a>
                                  <a href={`/api/pdf/${encodeURIComponent(inv.invoice_no)}?dl=1`} download className="p-2.5 bg-gray-900 hover:bg-black text-white rounded-xl transition-all shadow-sm" title="Download PDF">
                                    <Download size={17} />
                                  </a>
                                </>
                              ) : (
                                <button onClick={() => toast("PDF not available for old drafts.", { icon: "📄" })}
                                  className="px-3 py-2.5 bg-gray-900 text-white text-xs font-black rounded-xl">
                                  No PDF
                                </button>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Infinite Scroll Sentinel */}
          <div ref={observerTarget} className="pt-8 pb-4 text-center">
            {loadingMore ? (
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/40 py-3 px-5 rounded-2xl mx-auto w-fit border border-indigo-100 dark:border-indigo-900/50 shadow-sm">
                <DotsLoader size="xs" variant="indigo" />
                <span>Loading previous 2 months of instant bills...</span>
              </div>
            ) : hasMoreHistory && dateFilterPreset === 'loaded' ? (
              <button
                onClick={loadMoreHistory}
                className="px-5 py-2.5 bg-white dark:bg-[#0c1427] border border-gray-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 text-gray-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 text-xs font-black rounded-xl transition-all shadow-sm active:scale-95"
              >
                Load Older Bills (Previous 2 Months)
              </button>
            ) : (
              <p className="text-[11px] font-bold text-gray-400 dark:text-slate-500">
                {history.length > 0 ? "All historical instant bills loaded." : ""}
              </p>
            )}
          </div>

        </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Export Modal */}
      <InvoiceExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        type="instant"
        companies={companies}
      />
    </div>
  );
}