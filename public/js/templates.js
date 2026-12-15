/* CuteLink — shared template + relationship definitions (used by builder, birthday page and downloads) */
(function (global) {
  'use strict';

  var TEMPLATES = [
    {
      id: 'pink', name: 'Pink Romantic', emoji: '💖',
      desc: 'Roses, heartbeats & a love-letter feel',
      hero: 'center', gallery: 'polaroid',
      decor: ['💖', '💕', '🌹', '💗', '💞'],
      balloons: ['#FF568B', '#FF8FB1', '#FFC2D4', '#ffffff', '#ff3d7a'],
      confetti: ['#FF568B', '#FF8FB1', '#FFD1DF', '#ffffff', '#873BFF'],
      thumb: { bg: 'linear-gradient(160deg,#fff0f5,#ffd3e2)', ink: '#7a1f45', accent: '#FF568B', font: "'Dancing Script', cursive" },
      intro: 'Someone who adores you made this for you',
      kicker: 'Happy Birthday',
    },
    {
      id: 'purple', name: 'Purple Dreamy', emoji: '🔮',
      desc: 'Starry night sky with a dreamy glow',
      hero: 'split', gallery: 'masonry',
      decor: ['✨', '💜', '🌙', '⭐', '🪐'],
      balloons: ['#873BFF', '#b388ff', '#d9c2ff', '#FF568B', '#5b1fd1'],
      confetti: ['#873BFF', '#c9a2ff', '#ffffff', '#FF568B', '#ffd6f5'],
      thumb: { bg: 'radial-gradient(circle at 30% 20%,#6a2bd9,#2a0d5c 70%)', ink: '#f3e9ff', accent: '#c9a2ff', font: "'Great Vibes', cursive" },
      intro: 'Under a sky full of stars, a wish was made for you',
      kicker: 'Happy Birthday',
    },
    {
      id: 'cartoon', name: 'Cute Cartoon', emoji: '🧸',
      desc: 'Bouncy, colourful & full of giggles',
      hero: 'blob', gallery: 'sticker',
      decor: ['🎉', '🍭', '🧁', '🌈', '⭐', '🧸'],
      balloons: ['#ff6b6b', '#4dc3ff', '#ffd23f', '#7ee081', '#b28dff'],
      confetti: ['#ff6b6b', '#4dc3ff', '#ffd23f', '#7ee081', '#b28dff'],
      thumb: { bg: 'radial-gradient(rgba(255,180,40,.45) 1.5px, transparent 2px) 0 0 / 14px 14px, linear-gradient(180deg,#fff6cf,#ffe6ef)', ink: '#2b2350', accent: '#ff6b6b', font: "'Fredoka', sans-serif" },
      intro: 'Psst! Your party is waiting inside',
      kicker: 'Happy Birthday!',
    },
    {
      id: 'luxury', name: 'Luxury Black & Gold', emoji: '👑',
      desc: 'Elegant black, shimmering gold accents',
      hero: 'arch', gallery: 'carousel',
      decor: ['✨', '💛', '🥂', '⭐'],
      balloons: ['#d4af37', '#1a1a1a', '#f7e7a1', '#b8862b', '#2b2b2b'],
      confetti: ['#d4af37', '#f7e7a1', '#ffffff', '#b8862b', '#fff3c4'],
      thumb: { bg: 'linear-gradient(160deg,#0b0b0c,#1d1a14)', ink: '#f3e7c9', accent: '#d4af37', font: "'Great Vibes', cursive" },
      intro: 'An exclusive celebration, reserved only for you',
      kicker: 'Happy Birthday',
    },
    {
      id: 'floral', name: 'Pastel Floral', emoji: '🌸',
      desc: 'Soft petals, pastel blooms & garden calm',
      hero: 'wreath', gallery: 'scrapbook',
      decor: ['🌸', '🌷', '🌼', '🍃', '🌺'],
      balloons: ['#f7b6c8', '#c9e4c5', '#ffe3b3', '#d7c8f3', '#ffffff'],
      confetti: ['#f7b6c8', '#c9e4c5', '#ffe3b3', '#d7c8f3', '#e88fa5'],
      thumb: { bg: 'linear-gradient(160deg,#fffaf3,#fde4ea)', ink: '#5b4a3f', accent: '#e88fa5', font: "'Great Vibes', cursive" },
      intro: 'A little garden of love has bloomed for you',
      kicker: 'Happy Birthday',
    },
    {
      id: 'blue', name: 'Blue Magical', emoji: '🦋',
      desc: 'Glowing magic, twinkles & butterflies',
      hero: 'orbit', gallery: 'glow',
      decor: ['✨', '💙', '⭐', '🦋', '🌟'],
      balloons: ['#4fc3ff', '#7f8cff', '#b18cff', '#bdf2ff', '#1e88e5'],
      confetti: ['#7fd4ff', '#b18cff', '#ffffff', '#4fc3ff', '#fff59d'],
      thumb: { bg: 'radial-gradient(circle at 70% 20%,#1b5fc4,#071a3d 75%)', ink: '#eaf4ff', accent: '#7fd4ff', font: "'Pacifico', cursive" },
      intro: 'A little magic is about to happen…',
      kicker: 'Happy Birthday',
    },
  ];

  var R = function (label, emoji, tagline, wishes, final) {
    return { label: label, emoji: emoji, tagline: tagline, wishes: wishes, final: final };
  };

  var RELATIONSHIPS = {
    friend: R('Friend', '🤝', 'To a friend who makes every day brighter',
      ['May your year be full of laughter that hurts your cheeks', 'Here’s to more adventures, inside jokes and late-night talks'],
      'Lucky me to have a friend like you'),
    best_friend: R('Best Friend', '👯', 'To my favourite human, my partner in crime',
      ['You are the family I got to choose', 'May all your plans work out — and if not, I’ll be there with snacks'],
      'Best friends forever — no returns, no exchanges'),
    boyfriend: R('Boyfriend', '💑', 'To the one who holds my heart',
      ['Every day with you feels like my favourite day', 'May this year give you everything you’ve been dreaming of'],
      'I love you more than words, more than cake, more than everything'),
    girlfriend: R('Girlfriend', '💑', 'To the girl who stole my heart',
      ['Your smile is my favourite thing in the whole world', 'May this year be as beautiful as you are'],
      'You are my today and all of my tomorrows'),
    husband: R('Husband', '💍', 'To my forever person',
      ['Thank you for building a beautiful life with me', 'May your year be filled with peace, success and lots of love'],
      'Choosing you, every single day'),
    wife: R('Wife', '💍', 'To the queen of my heart and our home',
      ['You make every ordinary day feel special', 'May this year bring you all the happiness you give everyone'],
      'Forever grateful that you are mine'),
    sister: R('Sister', '👭', 'To the best sister in the whole universe',
      ['Thank you for the fights, the secrets and the endless love', 'May your year sparkle as much as you do'],
      'Sisters by blood, best friends by heart'),
    brother: R('Brother', '👬', 'To my brother, my forever protector',
      ['Growing up with you is my favourite story', 'May this year bring you big wins and bigger smiles'],
      'Forever proud to be your sibling'),
    mother: R('Mother', '👩‍👧', 'To the heart of our family',
      ['Thank you for your endless love and every sacrifice', 'May you be showered with all the care you give us'],
      'Everything I am, I owe to you, Maa'),
    father: R('Father', '👨‍👧', 'To my first hero',
      ['Thank you for always being our strength', 'May this year bring you good health and peace of mind'],
      'Forever your biggest fan, Papa'),
    son: R('Son', '👦', 'To our pride and joy',
      ['Watching you grow is our greatest blessing', 'May you chase every dream with a brave heart'],
      'We love you to the moon and back'),
    daughter: R('Daughter', '👧', 'To our little princess, our greatest blessing',
      ['You fill our home with sunshine and laughter', 'May life give you every beautiful thing you deserve'],
      'Forever our little girl'),
    crush: R('Crush', '🥰', 'To the person who makes my heart skip a beat',
      ['Your smile makes any day better', 'Hope your birthday is as amazing as you are'],
      'Just wanted to make you smile today'),
    colleague: R('Colleague', '💼', 'To the best teammate anyone could ask for',
      ['Thanks for making work feel a lot less like work', 'Wishing you success, growth and a well-deserved break'],
      'Cheers to you and to an amazing year ahead'),
    someone_special: R('Someone Special', '✨', 'To someone truly special',
      ['The world is better because you are in it', 'May every wish you make today come true'],
      'You deserve all the love in the world'),
  };

  var RELATIONSHIP_ORDER = ['friend', 'best_friend', 'boyfriend', 'girlfriend', 'husband', 'wife', 'sister', 'brother',
    'mother', 'father', 'son', 'daughter', 'crush', 'colleague', 'someone_special'];

  var GENERIC_WISHES = ['Today is all about you — eat the cake, make the wish, enjoy every moment'];

  global.CuteTemplates = {
    list: TEMPLATES,
    relationships: RELATIONSHIPS,
    relationshipOrder: RELATIONSHIP_ORDER,
    genericWishes: GENERIC_WISHES,
    get: function (id) {
      for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === id) return TEMPLATES[i];
      return TEMPLATES[0];
    },
    relationship: function (key) { return RELATIONSHIPS[key] || RELATIONSHIPS.someone_special; },
  };
})(typeof window !== 'undefined' ? window : this);
