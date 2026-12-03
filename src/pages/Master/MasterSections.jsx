import { useState, useEffect } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Modal } from "../../components/ui/modal";
import { DataTable, FilterSearch } from "../../components/shared";
import { useToast } from "../../hooks/use-toast";
import { Loader2Icon, Plus, Pencil, Trash2 } from "lucide-react";
import { ltoSupabase } from "../../lib/supabase/ltoClient";
import useAuthStore from "../../store/authStore";

const DASH = <span className="text-muted-foreground">-</span>;

const formatRate = (rate) =>
  rate !== null && rate !== undefined
    ? `₹${Number(rate).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : DASH;

// Edit / delete icon buttons shared by every row; `name` makes the labels unique per row.
function RowActions({ name, onEdit, onDelete }) {
  return (
    <div className="flex justify-end gap-1">
      <Button variant="outline" size="sm" onClick={onEdit} aria-label={`Edit ${name}`} title="Edit" className="h-7 px-2 text-primary hover:bg-accent">
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <Button variant="outline" size="sm" onClick={onDelete} aria-label={`Delete ${name}`} title="Delete" className="h-7 px-2 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive">
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}

// The Master sub-page that lives in this file: Item Master.
// (Dropdown, Company Details and TAT Master have their own pages.) Only the section being
// shown loads its data.
export default function MasterSections({ section }) {
  const { toast } = useToast();

  // ── Items tab state ──────────────────────────────────────────────────
  // Full CRUD on `lto_items` — the SAME shared item catalog table
  // Lead-To-Order-Supabase-New itself reads/writes (see ltoClient.js). This
  // used to be a 'item_name' dropdown category here; now it's its own tab
  // with a real table (name/code/rate/description), matching the dedicated
  // Items Master page LTO already has. lto_items now only holds the common
  // details (name, code, unit, updated_at/updated_by); rate, reseller rate and
  // the description (technical_specs) live in the item's 'basic' row of
  // lto_item_specs -- see Lead-To-Order-Supabase-New/Database/17_item_specs.sql.
  const { user: currentUser } = useAuthStore();
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemSearch, setItemSearch] = useState("");
  const [debouncedItemSearch, setDebouncedItemSearch] = useState("");
  const [itemPage, setItemPage] = useState(1);
  const [itemsPerPage] = useState(20);
  const [itemsTotalCount, setItemsTotalCount] = useState(0);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemModalMode, setItemModalMode] = useState("add"); // "add" | "edit"
  const [editingItem, setEditingItem] = useState(null);
  const [itemFormData, setItemFormData] = useState({ item_name: "", item_code: "", rate: "", description: "" });
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [deleteItemTarget, setDeleteItemTarget] = useState(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  const fetchItems = async () => {
    setItemsLoading(true);
    try {
      const from = (itemPage - 1) * itemsPerPage;
      const to = from + itemsPerPage - 1;

      let query = ltoSupabase
        .from("lto_items")
        .select("uuid, item_name, item_code, unit, lto_item_specs(rate, reseller_rate, technical_specs)", { count: "exact" })
        .eq("lto_item_specs.type", "basic");

      const term = debouncedItemSearch.trim();
      if (term) {
        const like = `%${term}%`;
        query = query.or(`item_name.ilike.${like},item_code.ilike.${like}`);
      }

      query = query.order("item_name", { ascending: true }).range(from, to);

      const { data, error, count } = await query;
      if (error) throw error;
      // Flatten the basic spec row so the table / edit form keep reading
      // item.rate / item.description.
      setItems(
        (data || []).map(({ lto_item_specs: specs, ...item }) => {
          const basic = (specs && specs[0]) || {};
          return { ...item, rate: basic.rate ?? null, reseller_rate: basic.reseller_rate ?? null, description: basic.technical_specs || "" };
        })
      );
      setItemsTotalCount(count || 0);
    } catch (error) {
      console.error("Error fetching items:", error);
      toast({ title: "Error", description: "Failed to load items", variant: "destructive" });
    } finally {
      setItemsLoading(false);
    }
  };

  const handleOpenItemModal = (mode, item = null) => {
    setItemModalMode(mode);
    setEditingItem(item);
    setItemFormData(
      item && mode === "edit"
        ? {
            item_name: item.item_name || "",
            item_code: item.item_code || "",
            rate: item.rate !== null && item.rate !== undefined ? String(item.rate) : "",
            description: item.description || "",
          }
        : { item_name: "", item_code: "", rate: "", description: "" }
    );
    setItemModalOpen(true);
  };

  const handleCloseItemModal = () => {
    setItemModalOpen(false);
    setEditingItem(null);
    setItemFormData({ item_name: "", item_code: "", rate: "", description: "" });
  };

  const handleSubmitItem = async (e) => {
    e.preventDefault();
    const name = itemFormData.item_name.trim();
    if (!name) {
      toast({ title: "Missing item name", description: "Item Name is required", variant: "destructive" });
      return;
    }
    const code = itemFormData.item_code.trim();
    if (!code) {
      toast({ title: "Missing item code", description: "Item Code is required", variant: "destructive" });
      return;
    }
    if (itemModalMode === "edit" && !editingItem?.uuid) {
      toast({ title: "Error", description: "Cannot save: this item has no uuid. Please refresh and try again.", variant: "destructive" });
      return;
    }

    setIsSavingItem(true);
    const payload = {
      item_name: name,
      item_code: code,
      rate: itemFormData.rate !== "" ? parseFloat(itemFormData.rate) : null,
      description: itemFormData.description.trim() || null,
    };
    // Who touched this item last -- stamped on every add/edit.
    const updatedBy = currentUser?.username || currentUser?.name || null;

    try {
      if (itemModalMode === "add") {
        // lto_add_item rejects a duplicate item code (DUPLICATE_CODE:<name>).
        const { data: newUuid, error } = await ltoSupabase.rpc("lto_add_item", {
          p_item_name: name,
          p_item_code: code,
          p_unit: "Nos",
          p_updated_by: updatedBy,
        });
        if (error) throw error;
        const { error: specError } = await ltoSupabase.from("lto_item_specs").insert({
          item_uuid: newUuid,
          type: "basic",
          rate: payload.rate,
          technical_specs: payload.description,
          updated_by: updatedBy,
        });
        if (specError) throw specError;
        toast({ title: "Success", description: "Item added successfully" });
      } else {
        // One call updates the item and its 'basic' spec row. The existing
        // reseller rate and unit are passed through unchanged.
        const { error } = await ltoSupabase.rpc("lto_save_item_details", {
          p_item_uuid: editingItem.uuid,
          p_item_name: name,
          p_item_code: code,
          p_unit: editingItem.unit || null,
          p_specs: [
            {
              type: "basic",
              rate: payload.rate,
              reseller_rate: editingItem.reseller_rate ?? null,
              technical_specs: payload.description,
            },
          ],
          p_updated_by: updatedBy,
        });
        if (error) throw error;
        toast({ title: "Success", description: "Item updated successfully" });
      }
      handleCloseItemModal();
      fetchItems();
    } catch (error) {
      console.error("Error saving item:", error);
      const dup = (error?.message || "").match(/DUPLICATE_CODE:(.*)$/);
      const message = dup
        ? `This item code is already used by "${dup[1].trim()}".`
        : error?.code === "23505"
          ? `An item named "${payload.item_name}" already exists. Choose a different name.`
          : (error.message || String(error));
      toast({ title: "Error", description: message, variant: "destructive" });
    } finally {
      setIsSavingItem(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!deleteItemTarget) return;
    setIsDeletingItem(true);
    try {
      const { error } = await ltoSupabase.from("lto_items").delete().eq("uuid", deleteItemTarget.uuid);
      if (error) throw error;
      toast({ title: "Success", description: "Item deleted successfully" });
      setDeleteItemTarget(null);
      fetchItems();
    } catch (error) {
      console.error("Error deleting item:", error);
      toast({ title: "Error", description: "Failed to delete item", variant: "destructive" });
    } finally {
      setIsDeletingItem(false);
    }
  };

  // Items tab: debounce the raw search input so we don't fire a query per
  // keystroke, then re-fetch whenever the page OR the debounced term changes.
  // A new search term also resets back to page 1 (a stale later page would
  // otherwise look like "no results" for an unrelated reason).
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedItemSearch(itemSearch.trim()), 400);
    return () => clearTimeout(timer);
  }, [itemSearch]);

  useEffect(() => {
    setItemPage(1);
  }, [debouncedItemSearch]);

  useEffect(() => {
    if (section === "items") fetchItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, itemPage, debouncedItemSearch]);

  const itemsTotalPages = Math.ceil(itemsTotalCount / itemsPerPage) || 1;

  return (
    <div className="space-y-4">
      {/* ── Items Tab ────────────────────────────────────────── */}
      {/* Full CRUD on `lto_items` — the SAME shared item catalog
          Lead-To-Order-Supabase-New reads/writes (see ltoClient.js).
          Every add/edit stamps user_who_updated + updated_at. */}
      {section === "items" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <FilterSearch value={itemSearch} onChange={setItemSearch} placeholder="Search items by name or code..." className="min-w-[220px]" />
            <Button type="button" onClick={() => handleOpenItemModal("add")} className="shrink-0">
              <Plus className="h-4 w-4" aria-hidden="true" /> Add Item
            </Button>
          </div>
          <DataTable
            headers={[
              { label: "Actions", className: "text-right w-24" },
              "Item Name",
              "Item Code",
              "Rate (₹)",
              "Description",
            ]}
            data={items}
            loading={itemsLoading}
            minWidth="min-w-[800px]"
            ariaLabel="Items"
            emptyTitle="No items found."
            currentPage={itemPage}
            totalPages={itemsTotalPages}
            itemsPerPage={itemsPerPage}
            totalResults={itemsTotalCount}
            onPageChange={(p) => setItemPage(Math.min(Math.max(1, p), itemsTotalPages))}
            onItemsPerPageChange={() => {}}
            itemsPerPageOptions={[itemsPerPage]}
            renderRow={(item) => (
              <tr key={item.uuid} className="transition-colors">
                <td className="px-3.5 py-2.5 text-right align-top">
                  <RowActions name={item.item_name} onEdit={() => handleOpenItemModal("edit", item)} onDelete={() => setDeleteItemTarget(item)} />
                </td>
                <td className="px-3.5 py-2.5 align-top text-sm font-semibold text-foreground">{item.item_name}</td>
                <td className="whitespace-nowrap px-3.5 py-2.5 align-top text-sm text-foreground">{item.item_code || DASH}</td>
                <td className="whitespace-nowrap px-3.5 py-2.5 align-top text-sm text-foreground">{formatRate(item.rate)}</td>
                <td className="max-w-xs truncate px-3.5 py-2.5 align-top text-sm text-foreground" title={item.description || ""}>{item.description || DASH}</td>
              </tr>
            )}
            renderCard={(item) => (
              <div key={item.uuid} className="rounded-lg border bg-card p-3 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-sm font-semibold text-foreground">{item.item_name}</p>
                  <RowActions name={item.item_name} onEdit={() => handleOpenItemModal("edit", item)} onDelete={() => setDeleteItemTarget(item)} />
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Item Code</dt>
                    <dd className="break-words text-foreground">{item.item_code || DASH}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Rate (₹)</dt>
                    <dd className="text-foreground">{formatRate(item.rate)}</dd>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <dt className="text-muted-foreground">Description</dt>
                    <dd className="break-words text-foreground">{item.description || DASH}</dd>
                  </div>
                </dl>
              </div>
            )}
          />
        </div>
      )}

      {/* Item add/edit modal */}
      <Modal
        isOpen={itemModalOpen}
        onClose={handleCloseItemModal}
        title={itemModalMode === "add" ? "Add Item" : "Edit Item"}
        size="md"
      >
        <form onSubmit={handleSubmitItem} className="p-2 space-y-4">
          <div className="space-y-1">
            <label htmlFor="master-f1" className="text-sm font-medium text-foreground">Item Name *</label>
            <Input id="master-f1"
              placeholder="e.g. Solar Panel 400W"
              value={itemFormData.item_name}
              onChange={(e) => setItemFormData((prev) => ({ ...prev, item_name: e.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="master-f2" className="text-sm font-medium text-foreground">Item Code *</label>
              <Input id="master-f2"
                placeholder="e.g. ITM-001"
                value={itemFormData.item_code}
                onChange={(e) => setItemFormData((prev) => ({ ...prev, item_code: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="master-f3" className="text-sm font-medium text-foreground">Rate (₹)</label>
              <Input id="master-f3"
                type="number"
                step="0.01"
                min="0"
                placeholder="e.g. 1500.00"
                value={itemFormData.rate}
                onChange={(e) => setItemFormData((prev) => ({ ...prev, rate: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor="master-f4" className="text-sm font-medium text-foreground">Description</label>
            <textarea id="master-f4"
              rows={3}
              placeholder="Enter additional details or specifications..."
              value={itemFormData.description}
              onChange={(e) => setItemFormData((prev) => ({ ...prev, description: e.target.value }))}
              className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={handleCloseItemModal} disabled={isSavingItem}>Cancel</Button>
            <Button type="submit" disabled={isSavingItem} >
              {isSavingItem && <Loader2Icon className="animate-spin w-4 h-4 mr-2" />}
              Save
            </Button>
          </div>
        </form>
      </Modal>

      {/* Item delete confirmation */}
      <Modal
        isOpen={!!deleteItemTarget}
        onClose={() => setDeleteItemTarget(null)}
        title="Delete Item"
        size="sm"
      >
        <div className="p-2 space-y-4">
          <p className="text-foreground">
            Delete <span className="font-semibold">{deleteItemTarget?.item_name}</span>? This item also disappears from Lead-To-Order's own Items Master, since both apps share the same catalog.
          </p>
          <div className="flex justify-end space-x-4">
            <Button type="button" variant="outline" onClick={() => setDeleteItemTarget(null)}>Cancel</Button>
            <Button type="button" onClick={handleDeleteItem} disabled={isDeletingItem} variant="destructive">
              {isDeletingItem && <Loader2Icon className="animate-spin w-4 h-4 mr-2" />}
              Delete
            </Button>
          </div>
        </div>
      </Modal>

    </div>
  );
}
