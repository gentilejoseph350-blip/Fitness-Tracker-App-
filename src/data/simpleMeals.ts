/* simpleMeals.ts — plain meals the app can suggest, put together from the everyday foods.
   Each food is its code in ukFoods.json and an amount in grams or ml, so the calories and protein
   always come from the same government table. Amounts are ordinary portions.
   To add one: a short id that never changes, a name, when you'd eat it, and what's in it. */
import type { When } from "../lib/mealIdeas";

export const SIMPLE_MEALS: [id: string, name: string, when: When[], foods: [code: string, amount: number][]][] = [
  // breakfast
  ["porridge", "Porridge with banana and peanut butter", ["breakfast"], [["11-1106", 240], ["14-318", 100], ["14-892", 15]]],
  ["eggs-toast", "Scrambled eggs on toast", ["breakfast", "lunch"], [["12-963", 120], ["11-982", 68]]],
  ["yogurt-granola", "Yogurt with berries and granola", ["breakfast"], [["12-533", 250], ["14-325", 80], ["11-939", 45]]],
  ["weetabix", "Weetabix with milk and a banana", ["breakfast"], [["11-773", 38], ["12-313", 200], ["14-318", 100]]],
  ["bacon-eggs", "Bacon, poached eggs and toast", ["breakfast"], [["19-500", 50], ["12-943", 100], ["11-982", 68]]],
  ["salmon-bagel", "Smoked salmon and cream cheese bagel", ["breakfast", "lunch"], [["11-970", 85], ["16-412", 50], ["12-551", 30]]],
  ["cheese-omelette", "Cheese omelette with tomatoes", ["breakfast", "lunch"], [["12-947", 180], ["13-519", 80]]],
  ["avocado-eggs", "Avocado and poached eggs on toast", ["breakfast", "lunch"], [["12-943", 100], ["14-386", 70], ["11-982", 68]]],
  // lunch
  ["beans-toast", "Cheesy beans on toast", ["lunch", "breakfast"], [["13-532", 200], ["11-982", 68], ["12-346", 30]]],
  ["chicken-wrap", "Chicken salad wrap", ["lunch"], [["18-323", 130], ["11-925", 62], ["13-520", 30], ["13-517", 85], ["17-679", 15]]],
  ["tuna-jacket", "Jacket potato with tuna and sweetcorn", ["lunch", "dinner"], [["13-491", 180], ["16-416", 110], ["13-529", 80], ["17-679", 15]]],
  ["bean-jacket", "Jacket potato with beans and cheese", ["lunch", "dinner"], [["13-491", 180], ["13-532", 200], ["12-346", 30]]],
  ["ham-sandwich", "Ham and cheese sandwich and an apple", ["lunch"], [["11-981", 80], ["19-496", 50], ["12-346", 30], ["14-319", 120]]],
  ["chicken-couscous", "Chicken, couscous and salad", ["lunch"], [["18-323", 130], ["11-902", 150], ["13-519", 80], ["13-523", 80]]],
  ["lentil-soup", "Lentil soup with a cheese roll", ["lunch"], [["17-698", 400], ["11-986", 55], ["12-348", 30]]],
  ["prawn-noodles", "Prawn noodle salad", ["lunch"], [["16-384", 120], ["11-725", 150], ["13-496", 80], ["13-523", 80]]],
  ["mackerel-potatoes", "Smoked mackerel, new potatoes and salad", ["lunch", "dinner"], [["16-414", 85], ["13-495", 175], ["15-648", 80]]],
  ["houmous-wrap", "Houmous, feta and salad wrap", ["lunch"], [["11-925", 62], ["13-556", 50], ["12-525", 30], ["15-648", 80]]],
  // dinner
  ["chicken-rice", "Chicken, rice and broccoli", ["dinner", "lunch"], [["18-323", 130], ["11-858", 180], ["13-503", 80]]],
  ["salmon-potatoes", "Salmon, new potatoes and green beans", ["dinner"], [["16-359", 120], ["13-495", 175], ["13-515", 80]]],
  ["steak-sweet-potato", "Steak, sweet potato and salad", ["dinner"], [["18-474", 175], ["13-672", 130], ["15-648", 80]]],
  ["chilli-rice", "Chilli con carne and rice", ["dinner"], [["19-478", 250], ["11-862", 180]]],
  ["bolognese", "Spaghetti bolognese and salad", ["dinner"], [["19-628", 400], ["15-648", 80]]],
  ["tikka-rice", "Chicken tikka masala and rice", ["dinner"], [["19-296", 300], ["11-858", 180]]],
  ["turkey-pasta", "Turkey mince pasta with peas", ["dinner"], [["18-354", 125], ["11-1129", 180], ["13-536", 80]]],
  ["cod-mash", "Baked cod, mash and peas", ["dinner"], [["16-373", 120], ["13-553", 180], ["13-536", 80]]],
  ["thighs-roasties", "Chicken thighs, roast potatoes and carrots", ["dinner"], [["18-319", 180], ["13-534", 150], ["13-497", 80]]],
  ["burger-roll", "Beef burger in a roll with salad", ["dinner", "lunch"], [["19-491", 90], ["11-1006", 55], ["15-648", 80]]],
  ["pork-mash", "Pork chop, mash and green beans", ["dinner"], [["18-534", 120], ["13-553", 180], ["13-515", 80]]],
  ["shepherds-pie", "Shepherd's pie and peas", ["dinner"], [["19-626", 350], ["13-536", 80]]],
  ["sausage-mash", "Sausages, mash and peas", ["dinner"], [["19-511", 135], ["13-553", 180], ["13-536", 80]]],
  ["lasagne", "Lasagne and salad", ["dinner"], [["19-481", 350], ["15-648", 80]]],
  ["fish-fingers", "Fish fingers, oven chips and peas", ["dinner"], [["16-405", 112], ["13-487", 135], ["13-536", 80]]],
  ["quorn-noodles", "Quorn and mushroom noodles", ["dinner"], [["13-574", 150], ["11-724", 150], ["13-505", 80]]],
  ["tofu-rice", "Tofu, brown rice and broccoli", ["dinner"], [["13-570", 200], ["11-869", 180], ["13-503", 80]]],
  ["lentils-rice", "Red lentils and rice with spinach", ["dinner"], [["13-658", 240], ["11-858", 180], ["13-521", 30]]],
  // small things
  ["yogurt-berries", "Yogurt and strawberries", ["snacks"], [["12-533", 200], ["14-324", 80]]],
  ["cottage-oatcakes", "Cottage cheese on oatcakes", ["snacks"], [["12-539", 100], ["11-823", 20]]],
  ["tuna-oatcakes", "Tuna on oatcakes", ["snacks"], [["16-416", 110], ["11-823", 30]]],
  ["boiled-eggs", "Two boiled eggs", ["snacks"], [["12-940", 100]]],
  ["apple-peanut", "Apple and peanut butter", ["snacks"], [["14-319", 120], ["14-892", 15]]],
  ["cold-chicken", "Cold chicken and cherry tomatoes", ["snacks"], [["18-330", 100], ["13-519", 80]]],
  ["banana-milk", "Banana and a glass of milk", ["snacks"], [["14-318", 100], ["12-313", 200]]],
  ["ham-cheese", "Ham and cheese slices", ["snacks"], [["19-496", 75], ["12-348", 30]]],
  ["almonds", "A handful of almonds", ["snacks"], [["14-896", 30]]],
  ["peanut-toast", "Peanut butter on toast", ["snacks", "breakfast"], [["11-982", 34], ["14-892", 15]]],
  ["chocolate-berries", "Dark chocolate and strawberries", ["snacks"], [["17-491", 25], ["14-324", 80]]],
  ["prawns", "Prawns and cucumber", ["snacks"], [["16-384", 100], ["13-523", 80]]],
];
