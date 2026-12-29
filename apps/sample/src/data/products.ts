// Fernleaf Goods' made-up catalogue (D-038).

export type Category = "Kitchen" | "Lighting" | "Linen" | "Garden" | "Stationery";

export interface Product {
  id: string;
  name: string;
  category: Category;
  price: number;
  stock: number;
}

export const categories: Category[] = ["Kitchen", "Lighting", "Linen", "Garden", "Stationery"];

export const products: Product[] = [
  { id: "P-101", name: "Stoneware mug", category: "Kitchen", price: 14, stock: 86 },
  { id: "P-102", name: "Oak serving board", category: "Kitchen", price: 38, stock: 24 },
  { id: "P-103", name: "Enamel colander", category: "Kitchen", price: 26, stock: 0 },
  { id: "P-104", name: "Glass storage jar", category: "Kitchen", price: 12, stock: 140 },
  { id: "P-105", name: "Cast iron pan", category: "Kitchen", price: 54, stock: 17 },
  { id: "P-201", name: "Rattan pendant shade", category: "Lighting", price: 72, stock: 9 },
  { id: "P-202", name: "Brass desk lamp", category: "Lighting", price: 95, stock: 13 },
  { id: "P-203", name: "Paper lantern", category: "Lighting", price: 22, stock: 58 },
  { id: "P-204", name: "Beeswax candle pair", category: "Lighting", price: 16, stock: 0 },
  { id: "P-205", name: "Clay table lamp", category: "Lighting", price: 110, stock: 6 },
  { id: "P-301", name: "Linen tea towel", category: "Linen", price: 11, stock: 210 },
  { id: "P-302", name: "Waffle bath towel", category: "Linen", price: 34, stock: 44 },
  { id: "P-303", name: "Wool throw", category: "Linen", price: 89, stock: 12 },
  { id: "P-304", name: "Cotton cushion cover", category: "Linen", price: 24, stock: 67 },
  { id: "P-305", name: "Linen napkin set", category: "Linen", price: 29, stock: 3 },
  { id: "P-401", name: "Terracotta planter", category: "Garden", price: 31, stock: 40 },
  { id: "P-402", name: "Watering can", category: "Garden", price: 45, stock: 21 },
  { id: "P-403", name: "Seed starter kit", category: "Garden", price: 19, stock: 75 },
  { id: "P-404", name: "Pruning shears", category: "Garden", price: 28, stock: 0 },
  { id: "P-405", name: "Bird feeder", category: "Garden", price: 36, stock: 15 },
  { id: "P-501", name: "Dot-grid notebook", category: "Stationery", price: 13, stock: 132 },
  { id: "P-502", name: "Walnut pen tray", category: "Stationery", price: 27, stock: 19 },
  { id: "P-503", name: "Wall planner", category: "Stationery", price: 18, stock: 50 },
  { id: "P-504", name: "Fountain pen", category: "Stationery", price: 64, stock: 8 },
];
