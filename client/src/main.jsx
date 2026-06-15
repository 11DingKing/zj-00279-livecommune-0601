import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import App from "./App.jsx";
import Home from "./pages/Home.jsx";
import ResourceDetail from "./pages/ResourceDetail.jsx";
import MyBookings from "./pages/MyBookings.jsx";
import CreditCenter from "./pages/CreditCenter.jsx";
import Admin from "./pages/Admin.jsx";
import AdminStats from "./pages/admin/Stats.jsx";
import AdminResources from "./pages/admin/Resources.jsx";
import AdminBookings from "./pages/admin/Bookings.jsx";
import AdminUsers from "./pages/admin/Users.jsx";
import AdminLevels from "./pages/admin/Levels.jsx";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Routes>
      <Route element={<App />}>
        <Route path="/" element={<Home />} />
        <Route path="/resource/:id" element={<ResourceDetail />} />
        <Route path="/mine" element={<MyBookings />} />
        <Route path="/credit" element={<CreditCenter />} />
        <Route path="/admin" element={<Admin />}>
          <Route index element={<Navigate to="/admin/stats" replace />} />
          <Route path="stats" element={<AdminStats />} />
          <Route path="resources" element={<AdminResources />} />
          <Route path="bookings" element={<AdminBookings />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="levels" element={<AdminLevels />} />
        </Route>
      </Route>
    </Routes>
  </BrowserRouter>,
);
