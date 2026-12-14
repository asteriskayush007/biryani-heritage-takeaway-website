export const categories = [
  "Biryanis",
  "Rolls",
  "Kebabs",
  "Grilled",
  "Chicken Gravy",
  "Mutton Gravy",
  "Breads",
  "Fried",
  "Combo Meals"
];

const today = new Date().getDay();
const isComboDay = today === 1 || today === 4;

export const menuItems = [
  // Biryanis
  { id: 1, name: "Awadhi Mutton Biryani", category: "Biryanis", halfPrice: 220, fullPrice: 420, pieces: "1 Plate", desc: "Fragrant basmati rice cooked with tender mutton.", image: "/images/menu/Awadhimutton.png" },
  { id: 2, name: "Awadhi Chicken Biryani", category: "Biryanis", halfPrice: 170, fullPrice: 320, pieces: "1 Plate", desc: "Classic Lucknowi style chicken biryani.", image: "/images/menu/Awadhichicken.png" },
  { id: 3, name: "Hyderabadi Chicken Biryani", category: "Biryanis", halfPrice: 190, fullPrice: 360, pieces: "1 Plate", desc: "Spicy and flavorful dum biryani.", image: "/images/menu/Hyderabadichicken.png" },

  // Rolls
  { id: 4, name: "Chicken Roll", category: "Rolls", fullPrice: 80, pieces: "1 Piece", desc: "Spicy chicken wrapped in a flaky paratha.", image: "/images/menu/chicken_roll.png" },
  { id: 5, name: "Mutton Kebab Roll", category: "Rolls", fullPrice: 100, pieces: "1 Piece", desc: "Juicy mutton kebabs rolled with mint chutney.", image: "/images/menu/mutton_kebab_roll.png" },

  // Kebabs
  { id: 6, name: "Shami Kebab", category: "Kebabs", halfPrice: 135, fullPrice: 250, pieces: "4 Pieces", desc: "Melt-in-mouth minced mutton patties.", image: "/images/menu/shami_kebab.png" },
  { id: 7, name: "Galawati Kebab", category: "Kebabs", halfPrice: 150, fullPrice: 280, pieces: "4 Pieces", desc: "Extremely tender Awadhi style kebabs.", image: "/images/menu/galawati_kebab.png" },

  // Grilled
  { id: 8, name: "Tandoori Chicken", category: "Grilled", halfPrice: 190, fullPrice: 360, pieces: "Half", desc: "Classic fire-roasted marinated chicken.", image: "/images/menu/tandoori_chicken.png" },
  { id: 9, name: "Chicken Tikka", category: "Grilled", halfPrice: 140, fullPrice: 260, pieces: "6 Pieces", desc: "Spiced boneless chicken chunks grilled to perfection.", image: "/images/menu/chicken_tikka.png" },
  { id: 10, name: "Chicken Malai Tikka", category: "Grilled", halfPrice: 140, fullPrice: 260, pieces: "6 Pieces", desc: "Creamy and mild grilled chicken kebabs.", image: "/images/menu/chicken_malai_tikka.png" },
  { id: 11, name: "Chicken Seekh Kebab", category: "Grilled", halfPrice: 190, fullPrice: 360, pieces: "4 Pieces", desc: "Minced chicken skewers cooked in tandoor.", image: "/images/menu/chicken_seekh_kebab.png" },
  { id: 12, name: "Fish Tikka", category: "Grilled", halfPrice: 140, fullPrice: 260, pieces: "6 Pieces", desc: "Marinated fish chunks grilled with spices.", image: "/images/menu/fish_tikka.png" },

  // Chicken Gravy
  { id: 13, name: "Butter Chicken", category: "Chicken Gravy", halfPrice: 140, fullPrice: 260, pieces: "Half", desc: "Chicken cooked in a rich, creamy tomato gravy.", image: "/images/menu/butter_chicken.png" },
  { id: 14, name: "Tawa Chicken", category: "Chicken Gravy", halfPrice: 140, fullPrice: 260, pieces: "Half", desc: "Spicy chicken cooked on a traditional flat iron pan.", image: "/images/menu/tawa_chicken.png" },
  { id: 15, name: "Chicken Changezi", category: "Chicken Gravy", halfPrice: 140, fullPrice: 260, pieces: "Half", desc: "Tangy and spicy chicken delicacy from old Delhi.", image: "/images/menu/chicken_changezi.png" },
  { id: 16, name: "Chicken Kali Mirch", category: "Chicken Gravy", halfPrice: 140, fullPrice: 260, pieces: "Half", desc: "Peppery and creamy chicken curry.", image: "/images/menu/chicken_kali_mirch.png" },
  { id: 17, name: "Rara Chicken", category: "Chicken Gravy", halfPrice: 160, fullPrice: 300, pieces: "Half", desc: "Chicken pieces cooked in minced chicken gravy.", image: "/images/menu/rara_chicken.png" },

  // Mutton Gravy
  { id: 18, name: "Mutton Korma", category: "Mutton Gravy", halfPrice: 235, fullPrice: 450, pieces: "Half", desc: "Rich and aromatic mutton curry slow-cooked.", image: "/images/menu/mutton_korma.png" },
  { id: 19, name: "Mutton Rara", category: "Mutton Gravy", halfPrice: 265, fullPrice: 510, pieces: "Half", desc: "Mutton pieces in a spicy minced mutton gravy.", image: "/images/menu/mutton_rara.png" },
  { id: 20, name: "Mutton Keema Kaleji", category: "Mutton Gravy", halfPrice: 235, fullPrice: 450, pieces: "1 Plate", desc: "Minced mutton and liver cooked with spices.", image: "/images/menu/mutton_keema_kaleji.png" },
  { id: 21, name: "Mutton Khada Masala", category: "Mutton Gravy", halfPrice: 235, fullPrice: 450, pieces: "Half", desc: "Mutton cooked with whole aromatic spices.", image: "/images/menu/mutton_rara.png" },


  // Breads
  { id: 22, name: "Mughalai Paratha", category: "Breads", fullPrice: 80, pieces: "1 Piece", desc: "Rich, multi-layered paratha.", image: "/images/menu/Mughalai_paratha.png" },
  { id: 23, name: "Lachha Paratha", category: "Breads", fullPrice: 60, pieces: "1 Piece", desc: "Crispy, flaky, multi-layered flatbread.", image: "/images/menu/lachha.png" },
  { id: 24, name: "Rumali Roti", category: "Breads", fullPrice: 30, pieces: "1 Piece", desc: "Paper-thin soft flatbread.", image: "/images/menu/Rumali.png" },

  // Fried
  { id: 25, name: "Chicken Fry", category: "Fried", fullPrice: 140, pieces: "Half", desc: "Crispy and spicy deep-fried chicken.", image: "/images/menu/tandoori_chicken.png" },
  { id: 26, name: "Fish Fry", category: "Fried", fullPrice: 190, pieces: "6 Pieces", desc: "Crunchy battered fish strips.", image: "/images/menu/fish_tikka.png" },

  // Combo Meals
  { id: 101, name: "Biryani + Coke Combo", category: "Combo Meals", fullPrice: isComboDay ? 99 : 170, originalPrice: 170, pieces: "1 Combo", desc: isComboDay ? "Awadhi Chicken Biryani + Coke Combo on Mondays and Thursdays" : "Awadhi Chicken Biryani + Coke Combo (Special price on Mondays and Thursdays)", image: "/images/menu/Combo1.jpg" }
  /*{ id: 102, name: "Mutton Lover's Combo", category: "Combo Meals", fullPrice: 549, pieces: "1 Combo", desc: "Awadhi Mutton Biryani + Galawati Kebab + Rumali Roti + Raita", image: "/images/menu/mutton_korma.png" },
  { id: 103, name: "Grilled Chicken Combo", category: "Combo Meals", fullPrice: 449, pieces: "1 Combo", desc: "Tandoori Chicken (Half) + Chicken Tikka + Lachha Paratha + Mint Chutney", image: "/images/menu/tandoori_chicken.png" },
  { id: 104, name: "Kebab Platter Combo", category: "Combo Meals", fullPrice: 499, pieces: "1 Combo", desc: "Shami Kebab (4pc) + Galawati Kebab (4pc) + Chicken Seekh (2pc) + Rumali Roti", image: "/images/menu/galawati_kebab.png" },
  { id: 105, name: "Family Chicken Combo", category: "Combo Meals", fullPrice: 699, pieces: "1 Combo", desc: "Butter Chicken (Full) + Chicken Biryani (Full) + 4 Lachha Paratha + Raita", image: "/images/menu/butter_chicken.png" },
  { id: 106, name: "Roll & Fry Combo", category: "Combo Meals", fullPrice: 299, pieces: "1 Combo", desc: "2 Chicken Rolls + Chicken Fry (Half) + Soft Drink", image: "/images/menu/chicken_roll.png" },*/
];

//Combo Meals
export const comboMeals = [
  {
    id: 101,
    name: "Biryani + Coke Combo",
    desc: isComboDay ? "Awadhi Chicken Biryani + Coke Combo on Mondays and Thursdays" : "Awadhi Chicken Biryani + Coke Combo (Special price on Mondays and Thursdays)",
    price: isComboDay ? 99 : 170,
    originalPrice: 170,
    tag: "BESTSELLER",
    image: "/images/menu/Combo1.jpg",
  }
];
