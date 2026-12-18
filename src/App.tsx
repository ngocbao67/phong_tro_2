/**
 * App Entry Point with Routing & State Providers
 */
import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CompareProvider } from './context/CompareContext';
import { ToastProvider } from './context/ToastContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { FloatingAiChat } from './components/ai/FloatingAiChat';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { HomePage } from './pages/HomePage';
import { RoomsPage } from './pages/RoomsPage';
import { RoomDetailPage } from './pages/RoomDetailPage';
import { AiSearchPage } from './pages/AiSearchPage';
import { ComparePage } from './pages/ComparePage';
import { FavoritesPage } from './pages/FavoritesPage';
import { OwnerDashboard } from './pages/OwnerDashboard';
import { AdminDashboard } from './pages/AdminDashboard';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CompareProvider>
          <BrowserRouter>
            <div className="min-h-screen flex flex-col bg-[#F8F7F4] text-stone-900 selection:bg-emerald-700 selection:text-white font-sans">
              <Navbar />
              <main className="flex-1">
                <ErrorBoundary>
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/rooms" element={<RoomsPage />} />
                    <Route path="/rooms/:id" element={<RoomDetailPage />} />
                    <Route path="/ai-search" element={<AiSearchPage />} />
                    <Route path="/compare" element={<ComparePage />} />
                    <Route path="/favorites" element={<FavoritesPage />} />
                    <Route path="/owner" element={<OwnerDashboard />} />
                    <Route path="/admin" element={<AdminDashboard />} />
                  </Routes>
                </ErrorBoundary>
              </main>
              <Footer />
              {/* Global Floating AI Chatbot accessible on every page */}
              <FloatingAiChat />
            </div>
          </BrowserRouter>
        </CompareProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
