import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';
import AnalyticsTracker from './components/AnalyticsTracker';
import NewYearOverlay from './components/NewYearOverlay';
import WelcomePopupModal from './components/WelcomePopupModal';
import Home from './pages/Home';
import Dinamicas from './pages/Dinamicas';
import Sobre from './pages/Sobre';
import Noticias from './pages/Noticias';
import NoticiaDetalle from './pages/NoticiaDetalle';
import EventoDetalle from './pages/EventoDetalle';
import TierList from './pages/TierList';
import Minijuegos from './pages/Minijuegos';
import Perfil from './pages/Perfil';
import Ayuda from './pages/Ayuda';
import Legal from './pages/Legal';
import Tcg from './pages/Tcg';
import TrabajaConNosotros from './pages/TrabajaConNosotros';
import NotFound from './pages/NotFound';

const App: React.FC = () => {
  return (
    <Router>
      <ScrollToTop />
      <AnalyticsTracker />
      <div className="app-wrapper">
        <Navbar />

        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/dinamicas" element={<Dinamicas />} />
            <Route path="/dinamicas/:slug" element={<EventoDetalle />} />
            <Route path="/sobre" element={<Sobre />} />
            <Route path="/tierlists" element={<TierList />} />
            <Route path="/noticias" element={<Noticias />} />
            <Route path="/noticias/:slug" element={<NoticiaDetalle />} />
            <Route path="/minijuegos" element={<Minijuegos />} />
            <Route path="/tcg" element={<Tcg />} />
            <Route path="/perfil" element={<Perfil />} />
            <Route path="/ayuda" element={<Ayuda />} />
            <Route path="/trabaja-con-nosotros" element={<TrabajaConNosotros />} />
            <Route path="/legal" element={<Legal />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>

        <Footer />
      </div>
      <NewYearOverlay />
      <WelcomePopupModal />
    </Router>
  );
};

export default App;
