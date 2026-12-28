/* everydayFoods.ts — the foods people actually log, with a plain name and a typical portion.
   The numbers themselves come from the UK government table (ukFoods.json), by its code.
   Portions are typical UK sizes, not measurements, so the app calls them "about".
   To add one: find its code in ukFoods.json and add a line: code, name, what one is, grams or ml,
   and any other words people might type for it. */
export const EVERYDAY: [code: string, name: string, serving: string, amount: number, also?: string][] = [
  // eggs
  ["12-940", "Egg, boiled", "medium egg", 50], ["12-944", "Egg, fried", "egg", 60], ["12-943", "Egg, poached", "medium egg", 50],
  ["12-963", "Egg, scrambled", "egg", 60], ["12-937", "Egg, raw", "medium egg", 50], ["12-938", "Egg white, raw", "egg white", 33],
  ["12-946", "Omelette, plain", "2-egg omelette", 120], ["12-947", "Omelette, cheese", "2-egg omelette", 180],
  // bread
  ["11-980", "White bread", "slice", 40], ["11-1001", "White toast", "slice", 33], ["11-981", "Wholemeal bread", "slice", 40], ["11-982", "Wholemeal toast", "slice", 34],
  ["11-971", "Brown bread", "slice", 40], ["11-1006", "Bread roll, white", "roll", 55], ["11-986", "Bread roll, wholemeal", "roll", 55], ["11-970", "Bagel", "bagel", 85],
  ["11-925", "Tortilla wrap", "large wrap", 62, "tortilla"], ["11-989", "Crumpet, toasted", "crumpet", 50], ["11-542", "English muffin, toasted", "muffin", 65], ["11-988", "Croissant", "croissant", 60],
  ["11-937", "Garlic bread", "slice", 25],
  // breakfast
  ["11-788", "Porridge oats, dry", "serving", 40], ["11-1108", "Porridge, made with whole milk", "bowl", 240], ["11-1106", "Porridge, made with milk and water", "bowl", 240], ["11-1107", "Porridge, made with water", "bowl", 240],
  ["11-742", "Corn flakes", "bowl", 30], ["11-773", "Weetabix", "biscuit", 19], ["11-763", "Bran flakes", "bowl", 30], ["11-775", "Shredded wheat", "biscuit", 22],
  ["11-779", "Fruit and fibre cereal", "bowl", 40], ["11-939", "Crunchy muesli or granola, with nuts", "bowl", 45],
  // rice, pasta, potatoes
  ["11-862", "White rice, cooked", "portion", 180], ["11-858", "Basmati rice, cooked", "portion", 180], ["11-857", "Basmati rice, dry", "portion", 65], ["11-869", "Brown rice, cooked", "portion", 180],
  ["11-444", "Egg fried rice, takeaway", "portion", 250], ["11-1129", "Pasta, cooked", "portion", 180], ["11-716", "Pasta, dry", "portion", 75],
  ["11-724", "Egg noodles, cooked", "portion", 150], ["11-725", "Rice noodles, cooked", "portion", 150], ["11-902", "Couscous, cooked", "portion", 150],
  ["13-491", "Jacket potato, with skin", "medium potato", 180], ["13-490", "Boiled potatoes", "portion", 175], ["13-495", "New potatoes, boiled", "portion", 175],
  ["13-553", "Mashed potato, with butter", "portion", 180], ["13-534", "Roast potatoes", "portion", 150], ["13-672", "Sweet potato, baked", "medium potato", 130],
  ["13-487", "Oven chips", "portion", 135], ["13-485", "Chips, from a chip shop", "portion", 250], ["13-486", "Fries, fast food", "medium fries", 110],
  // chicken and turkey
  ["18-323", "Chicken breast, grilled", "breast", 130], ["18-290", "Chicken breast, raw", "breast", 165], ["18-330", "Roast chicken, white meat", "portion", 100], ["18-331", "Roast chicken", "portion", 100],
  ["18-319", "Chicken thigh, cooked, no skin", "thigh", 60], ["18-356", "Turkey breast, grilled", "portion", 120], ["18-354", "Turkey mince, cooked", "portion", 125],
  // beef, pork, lamb
  ["18-470", "Beef mince, cooked", "portion", 125], ["18-507", "Lean beef mince, cooked", "portion", 125], ["18-469", "Beef mince, raw", "portion", 125], ["18-508", "Lean beef mince, raw", "portion", 125],
  ["18-474", "Rump steak, grilled, lean", "steak", 175], ["18-070", "Sirloin steak, medium-rare, lean", "steak", 170], ["18-020", "Fillet steak, grilled, lean", "steak", 150],
  ["19-491", "Beef burger, grilled", "quarter pounder", 90], ["19-545", "Cheeseburger, takeaway", "burger", 115], ["19-544", "Hamburger, takeaway", "burger", 100],
  ["19-500", "Bacon, back, grilled", "rasher", 25], ["19-509", "Pork sausage, grilled", "sausage", 45], ["19-511", "Reduced fat pork sausage, grilled", "sausage", 45], ["19-496", "Ham", "slice", 25],
  ["18-534", "Pork chop, grilled, lean", "chop", 120], ["18-137", "Roast lamb leg, lean", "portion", 90], ["19-516", "Chorizo", "portion", 30], ["19-517", "Salami", "slice", 8],
  // fish
  ["16-416", "Tuna, tinned in brine, drained", "tin", 110], ["16-417", "Tuna, tinned in oil, drained", "tin", 110], ["16-359", "Salmon, baked", "fillet", 120], ["16-412", "Smoked salmon", "portion", 50],
  ["16-373", "Cod, baked", "fillet", 120], ["16-427", "Battered cod, from a chip shop", "fish", 180], ["16-405", "Fish finger, grilled", "finger", 28], ["16-384", "Prawns, cooked", "portion", 80], ["16-414", "Smoked mackerel", "fillet", 85],
  // dairy
  ["12-313", "Semi-skimmed milk", "glass", 200], ["12-307", "Skimmed milk", "glass", 200], ["12-596", "Whole milk", "glass", 200],
  ["12-346", "Cheddar", "small matchbox piece", 30], ["12-348", "Half-fat Cheddar", "small matchbox piece", 30], ["12-539", "Cottage cheese", "portion", 100], ["12-360", "Mozzarella", "ball", 125],
  ["12-525", "Feta", "portion", 30], ["12-496", "Halloumi", "2 slices", 60], ["12-551", "Cream cheese", "portion", 30], ["12-526", "Parmesan", "tablespoon", 5],
  ["12-555", "Greek style yogurt, plain", "pot", 150], ["12-379", "Low fat yogurt, plain", "pot", 125], ["12-533", "Fat free yogurt, plain", "pot", 125], ["12-380", "Low fat yogurt, fruit", "pot", 125],
  ["17-685", "Butter", "spread on a slice", 8], ["12-334", "Double cream", "tablespoon", 15], ["12-508", "Vanilla ice cream", "scoop", 60], ["12-519", "Custard", "portion", 120],
  // meat-free
  ["13-574", "Quorn pieces", "portion", 100], ["13-570", "Tofu", "portion", 100], ["13-532", "Baked beans", "half a tin", 200], ["13-556", "Houmous", "portion", 50],
  ["13-660", "Kidney beans, tinned", "half a tin", 120], ["13-658", "Red lentils, cooked", "portion", 120],
  // fruit
  ["14-318", "Banana", "banana, peeled", 100], ["14-319", "Apple", "apple", 120], ["14-327", "Orange", "orange, peeled", 140], ["14-365", "Pear", "pear", 150], ["14-350", "Grapes", "handful", 80],
  ["14-324", "Strawberries", "7 strawberries", 80], ["14-325", "Blueberries", "handful", 80], ["14-371", "Kiwi", "kiwi", 60], ["14-378", "Mango", "half a mango", 100], ["14-394", "Dates, dried", "date", 8],
  // veg
  ["14-386", "Avocado", "half an avocado", 70], ["13-503", "Broccoli, boiled", "portion", 80], ["13-497", "Carrots, boiled", "portion", 80], ["13-496", "Carrot, raw", "carrot", 80], ["13-536", "Peas, boiled", "portion", 80],
  ["13-529", "Sweetcorn, tinned", "portion", 80], ["13-515", "Green beans, boiled", "portion", 80], ["13-517", "Tomato", "tomato", 85], ["13-519", "Cherry tomatoes", "7 tomatoes", 80], ["13-523", "Cucumber", "5 cm piece", 80],
  ["13-520", "Lettuce", "handful", 30], ["13-505", "Mushrooms, raw", "handful", 80], ["13-521", "Spinach, raw", "handful", 30], ["15-648", "Green salad", "bowl", 80], ["15-635", "Coleslaw", "portion", 50],
  // nuts and spreads
  ["14-892", "Peanut butter", "tablespoon", 15], ["14-834", "Peanuts, salted", "handful", 30], ["14-896", "Almonds", "handful", 30], ["14-812", "Cashews, salted", "handful", 30], ["14-880", "Mixed nuts", "handful", 30], ["14-879", "Walnuts", "handful", 30],
  ["17-687", "Chocolate nut spread", "tablespoon", 15], ["17-073", "Jam", "tablespoon", 15], ["17-050", "Honey", "teaspoon", 7], ["17-063", "Sugar", "teaspoon", 4],
  // sauces and oils
  ["17-038", "Olive oil", "tablespoon", 14], ["17-654", "Mayonnaise", "tablespoon", 15], ["17-679", "Light mayonnaise", "tablespoon", 15], ["17-709", "Ketchup", "tablespoon", 17], ["17-622", "Green pesto", "tablespoon", 20], ["17-725", "Gravy", "portion", 70],
  // ready meals and takeaways
  ["11-936", "Cheese and tomato pizza", "half a pizza", 175], ["11-1015", "Meat pizza", "half a pizza", 190], ["19-628", "Spaghetti bolognese", "plate", 400], ["19-481", "Lasagne", "portion", 350], ["19-478", "Chilli con carne", "portion", 250],
  ["19-626", "Shepherd's pie", "portion", 350], ["11-954", "Macaroni cheese", "portion", 300], ["19-520", "Chicken curry", "portion", 300], ["19-296", "Chicken tikka masala", "portion", 300], ["19-565", "Chicken korma", "portion", 300],
  ["19-526", "Doner kebab, with pitta and salad", "kebab", 350], ["19-525", "Shish kebab, with pitta and salad", "kebab", 330], ["19-466", "Cornish pasty", "pasty", 200], ["17-652", "Cream of tomato soup", "half a tin", 200], ["17-698", "Lentil soup", "half a tin", 200], ["17-714", "Chicken noodle soup", "bowl", 250],
  // snacks
  ["17-671", "Crisps", "25 g bag", 25], ["17-648", "Milk chocolate", "4 squares", 25], ["17-491", "Dark chocolate", "4 squares", 25], ["17-668", "Mars bar", "bar", 51], ["17-670", "Snickers", "bar", 48],
  ["11-799", "Digestive biscuit", "biscuit", 15], ["11-807", "Chocolate digestive", "biscuit", 17], ["11-815", "Chocolate chip cookie", "biscuit", 11], ["11-814", "Flapjack", "flapjack", 60], ["11-819", "Cereal bar, fruit and nut", "bar", 30],
  ["11-849", "Jam doughnut", "doughnut", 75], ["11-738", "Muffin", "muffin", 85], ["11-823", "Oatcake", "oatcake", 10], ["17-692", "Popcorn, salted", "bowl", 25],
  // drinks
  ["17-169", "Tea, with semi-skimmed milk", "mug", 260], ["17-165", "Black tea", "mug", 260], ["17-157", "Coffee, with semi-skimmed milk", "mug", 260], ["17-833", "Black coffee", "mug", 260], ["17-632", "Latte or cappuccino", "medium", 350],
  ["14-329", "Orange juice", "small glass", 150], ["14-331", "Apple juice", "small glass", 150], ["17-747", "Smoothie", "glass", 250], ["17-175", "Cola", "can", 330], ["17-505", "Diet cola", "can", 330], ["17-179", "Lemonade", "can", 330], ["17-672", "Energy drink", "can", 250],
  ["17-751", "Lager, premium", "pint", 568, "beer"], ["17-749", "Lager, standard", "pint", 568, "beer"], ["17-506", "Bitter", "pint", 568, "beer"], ["17-767", "Guinness", "pint", 568, "beer stout"], ["17-222", "Dry cider", "pint", 568], ["17-752", "Red wine", "medium glass", 175], ["17-755", "White wine, dry", "medium glass", 175], ["17-247", "Spirits, 40%", "single", 25, "vodka gin whisky rum shot"],
];
