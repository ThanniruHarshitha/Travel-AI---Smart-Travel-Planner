import React, { createContext, useEffect, useState } from 'react';

export const LanguageContext = createContext({
  language: 'en',
  setLanguage: () => {},
  t: (key, fallback) => fallback || key
});

const DICTIONARY = {
  en: {
    'nav.home': 'Home',
    'nav.planTrip': 'Plan Trip',
    'nav.explore': 'Explore',
    'nav.search': 'Search',
    'nav.groupTrips': 'Group Trips',
    'nav.myTrips': 'My Trips',
    'nav.logout': 'Logout',
    'budget.title': 'Budget Summary & Expense Breakdown',
    'weather.title': 'Weather Forecast & Advisory',
    'packing.title': 'Smart Packing Checklist',
    'group.title': 'Collaborative Group Planning',
    'adaptive.title': 'Adaptive Trip Assistant',
    'safety.title': 'Safety & Local Pulse',
    'explore.title': 'Destination Explorer'
  },
  hi: {
    'nav.home': 'होम',
    'nav.planTrip': 'यात्रा योजना',
    'nav.explore': 'गंतव्य खोजें',
    'nav.search': 'खोज',
    'nav.groupTrips': 'समूह यात्राएं',
    'nav.myTrips': 'मेरी यात्राएं',
    'nav.logout': 'लॉगआउट',
    'budget.title': 'बजट सारांश और खर्च विवरण',
    'weather.title': 'मौसम पूर्वानुमान और सलाह',
    'packing.title': 'स्मार्ट पैकिंग सूची',
    'group.title': 'सहयोगी समूह यात्रा योजना',
    'adaptive.title': 'अनुकूली यात्रा सहायक',
    'safety.title': 'सुरक्षा और स्थानीय जानकारी',
    'explore.title': 'गंतव्य एक्सप्लोरर'
  },
  te: {
    'nav.home': 'హోమ్',
    'nav.planTrip': 'ప్రయాణ ప్రణాళిక',
    'nav.explore': 'గమ్యస్థానాలు',
    'nav.search': 'శోధన',
    'nav.groupTrips': 'గ్రూప్ ట్రిప్స్',
    'nav.myTrips': 'నా ట్రిప్స్',
    'nav.logout': 'లాగౌట్',
    'budget.title': 'బడ్జెట్ సారాంశం మరియు ఖర్చుల వివరాలు',
    'weather.title': 'వాతావరణ సూచన మరియు సలహా',
    'packing.title': 'స్మార్ట్ ప్యాకింగ్ జాబితా',
    'group.title': 'సమిష్టి గ్రూప్ ప్రణాళిక',
    'adaptive.title': 'అడాప్టివ్ ట్రిప్ అసిస్టెంట్',
    'safety.title': 'భద్రత మరియు స్థానిక సమాచారం',
    'explore.title': 'గమ్యస్థాన అన్వేషణ'
  }
};

export const LanguageProvider = ({ children }) => {
  const [language, setLanguageState] = useState(() => {
    const saved = localStorage.getItem('travelai_lang');
    return ['en', 'hi', 'te'].includes(saved) ? saved : 'en';
  });

  const setLanguage = (lang) => {
    const valid = ['en', 'hi', 'te'].includes(lang) ? lang : 'en';
    setLanguageState(valid);
    localStorage.setItem('travelai_lang', valid);
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = (key, fallback) => {
    return DICTIONARY[language]?.[key] || DICTIONARY.en[key] || fallback || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};
