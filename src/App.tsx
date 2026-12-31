import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { AppProvider } from './state/AppContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Uebersicht from './pages/Uebersicht';
import Pipeline from './pages/Pipeline';
import Inserate from './pages/Inserate';
import Detail from './pages/Detail';
import Dokumente from './pages/Dokumente';
import KartePage from './pages/Karte';
import Einstellungen from './pages/Einstellungen';
import Lauf from './pages/Lauf';
import Radar from './pages/Radar';
import Steuern from './pages/Steuern';
import Bauland from './pages/Bauland';
import Parzellen from './pages/Parzellen';

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (session === undefined) { return null; }
  if (session === null) { return <Login />; }

  return (
    <AppProvider session={session}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Uebersicht />} />
          <Route path="/pipeline" element={<Pipeline />} />
          <Route path="/inserate" element={<Inserate />} />
          <Route path="/miete" element={<Inserate key="miete" angebot="miete" />} />
          <Route path="/inserate/:id" element={<Detail />} />
          <Route path="/karte" element={<KartePage />} />
          <Route path="/projekte" element={<Radar bereich="projekte" />} />
          <Route path="/radar" element={<Radar bereich="baugesuche" />} />
          <Route path="/steuern" element={<Steuern />} />
          <Route path="/bauland" element={<Bauland />} />
          <Route path="/parzellen" element={<Parzellen />} />
          <Route path="/einstellungen" element={<Einstellungen />} />
          <Route path="/lauf" element={<Lauf />} />
          <Route path="/dokumente" element={<Dokumente />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AppProvider>
  );
}
