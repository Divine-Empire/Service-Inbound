import { supabase } from "./client";

// Single source of truth for engineer dropdowns: public.engineer_list (view) = logins whose role is
// Engineer (any system) and who can log in. Changing a user's role or disabling them updates it.
export async function fetchEngineerNames() {
  const { data, error } = await supabase
    .from("engineer_list")
    .select("engineer_name")
    .order("engineer_name", { ascending: true });

  if (error) throw error;
  return [...new Set((data || []).map((r) => r.engineer_name))].filter(Boolean);
}

// Engineer name + WhatsApp number pairs (same engineer_list view), for dropdowns that need both.
export async function fetchEngineerContacts() {
  const { data, error } = await supabase
    .from("engineer_list")
    .select("engineer_name, phone_number")
    .order("engineer_name", { ascending: true });

  if (error) throw error;
  return (data || []).filter((r) => r.engineer_name);
}
