import { supabase } from "./supabase/client";

// CRM names, from the rotation tables shared with Service-Support (Service-Inbound has its own
// turn / counter columns there, migration 0087).

export const normCrm = (v) => String(v ?? "").trim().toUpperCase();

let crmNamesPromise = null;

// The CRM names, loaded once per page load.
export function fetchCrmNames() {
  if (!crmNamesPromise) {
    crmNamesPromise = supabase
      .from("sss_crm_rotation")
      .select("crm_name")
      .order("sort_order", { ascending: true })
      .then(({ data, error }) => {
        if (error) throw error;
        return (data || []).map((r) => normCrm(r.crm_name)).filter(Boolean);
      })
      .catch((err) => {
        console.error("Failed to load CRM names:", err);
        crmNamesPromise = null; // try again next time
        return [];
      });
  }
  return crmNamesPromise;
}


let salesCrmNamesPromise = null;

// The sales CRM names (sss_sales_crm_rotation, migration 0106), loaded once per page load.
export function fetchSalesCrmNames() {
  if (!salesCrmNamesPromise) {
    salesCrmNamesPromise = supabase
      .from("sss_sales_crm_rotation")
      .select("crm_name")
      .order("sort_order", { ascending: true })
      .then(({ data, error }) => {
        if (error) throw error;
        return (data || []).map((r) => normCrm(r.crm_name)).filter(Boolean);
      })
      .catch((err) => {
        console.error("Failed to load sales CRM names:", err);
        salesCrmNamesPromise = null; // try again next time
        return [];
      });
  }
  return salesCrmNamesPromise;
}
