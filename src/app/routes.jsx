import { lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Layout from "./layout";
import ProtectedRoute from "../components/ProtectedRoute";
import useAuthStore from "../store/authStore";
import Login from "../pages/Login/Login";

// Each page is its own chunk, loaded on first visit (Layout wraps <Outlet /> in Suspense).
const Dashboard = lazy(() => import("../pages/Dashboard/Dashboard"));
const Tickets = lazy(() => import("../pages/Tickets/Tickets"));
const MachineReceived = lazy(() => import("../pages/MachineReceived/MachineReceived"));
const Quotation = lazy(() => import("../pages/Quotation/Quotation"));
const FollowUp = lazy(() => import("../pages/FollowUp/FollowUp"));
const CrmVerification = lazy(() => import("../pages/CrmVerification/CrmVerification"));
const Invoice = lazy(() => import("../pages/Invoice/Invoice"));
const Calibration = lazy(() => import("../pages/Calibration/Calibration"));
const CalibrationWhatsapp = lazy(() => import("../pages/CalibrationWhatsapp/CalibrationWhatsapp"));
const MachineHandover = lazy(() => import("../pages/MachineHandover/MachineHandover"));
const CancelledTickets = lazy(() => import("../pages/Cancelled_Tickets/Cancelled_Tickets"));
const Report = lazy(() => import("../pages/Report/Report"));
const MasterDropdown = lazy(() => import("../pages/Master/DropdownMaster"));
const MasterCompany = lazy(() => import("../pages/Master/CompanyDetails"));
const MasterSections = lazy(() => import("../pages/Master/MasterSections"));
const TatConfig = lazy(() => import("../pages/Master/tat-config"));
const CrmDistribution = lazy(() => import("../pages/Master/CrmDistribution"));

// Page-access guard: key = `name` of the matching entry in config/navigation.js.
const guard = (name, element) => <ProtectedRoute pageKey={name}>{element}</ProtectedRoute>;
const admin = (element) => <ProtectedRoute requiredRole="admin">{element}</ProtectedRoute>;

// /master lands on Dropdown for admins (their first sub-page) and on Client Master for everyone else.
function MasterIndexRedirect() {
  const isAdmin = useAuthStore((s) => s.user?.role === "admin");
  return <Navigate to={isAdmin ? "/master/dropdown" : "/master/company"} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={guard("Dashboard", <Dashboard />)} />
        <Route path="tickets" element={guard("Ticket-and-Enquiry", <Tickets />)} />
        <Route path="machine-received" element={guard("Machine Received", <MachineReceived />)} />
        <Route path="quotation" element={guard("Quotation", <Quotation />)} />
        <Route path="followup" element={guard("Follow-Up", <FollowUp />)} />
        <Route path="crm-verification" element={guard("CRM Verification", <CrmVerification />)} />
        <Route path="invoice" element={guard("Invoice", <Invoice />)} />
        <Route path="calibration" element={guard("Calibration", <Calibration />)} />
        <Route path="whatsapp" element={admin(<CalibrationWhatsapp />)} />
        <Route path="machine-handover" element={guard("Spare Dispatch Details", <MachineHandover />)} />
        <Route path="cancel" element={guard("Cancel", <CancelledTickets />)} />
        <Route path="report" element={guard("Report", <Report />)} />
        <Route path="master" element={<MasterIndexRedirect />} />
        <Route path="master/dropdown" element={admin(<MasterDropdown />)} />
        {/* Client Master: open to every signed-in user. */}
        <Route path="master/company" element={<MasterCompany />} />
        <Route path="master/items" element={admin(<MasterSections section="items" />)} />
        <Route path="master/engineers" element={<Navigate to="/master" replace />} />
        <Route path="master/tat" element={admin(<TatConfig />)} />
        <Route path="master/crm-distribution" element={admin(<CrmDistribution />)} />
        <Route path="tat-config" element={<Navigate to="/master/tat" replace />} />
        <Route path="settings" element={<Navigate to="/" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
