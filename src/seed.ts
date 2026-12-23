/**
 * CaterPro seed.
 *
 * Prerequisites: MongoDB reachable via MONGODB_URI and the Next.js CLIENT
 * running at CLIENT_URL (BetterAuth sign-up creates the login-able users).
 * Gemini / SSLCommerz are NOT required.
 *
 * Idempotent-ish: categories upsert by slug, users are promoted/updated by
 * email, packages upsert by title, bookings/transactions upsert by
 * bookingCode/tran_id. Re-running refreshes seed data without duplicates.
 * It does NOT delete non-seed data.
 */
import mongoose from "mongoose";
import { env, warnMissingEnv } from "./config/env";
import { Booking } from "./models/Booking";
import { Category } from "./models/Category";
import { Package, type IMenuItem } from "./models/Package";
import { Transaction } from "./models/Transaction";
import { User, type IUser } from "./models/User";
import { computeTotal } from "./utils/bookingRules";
import { slugify } from "./utils/misc";

const img = (id: string) => `https://images.unsplash.com/photo-${id}?w=1200&q=80`;

const CATEGORIES = [
  { name: "Wedding", description: "Elegant wedding feasts, from holud to reception.", imageOrIcon: img("1519225421980-715cb0215aed") },
  { name: "Corporate", description: "Office lunches, conferences and company events.", imageOrIcon: img("1511578314322-379afb476865") },
  { name: "Birthday", description: "Joyful birthday spreads for all ages.", imageOrIcon: img("1530103862676-de8c9debad1d") },
  { name: "Outdoor", description: "Picnics, BBQ nights and open-air gatherings.", imageOrIcon: img("1555939594-58d7cb561ad1") },
  { name: "Family Gathering", description: "Warm family get-togethers and reunions.", imageOrIcon: img("1529156069898-49953e39b3ac") },
];

function menu(items: [string, IMenuItem["category"], string][]): IMenuItem[] {
  return items.map(([name, category, description], i) => ({
    id: `item-${i + 1}`,
    name,
    category,
    description,
  }));
}

const PACKAGES = [
  {
    title: "Royal Wedding Feast",
    category: "Wedding",
    pricePerPerson: 1250,
    minGuests: 200,
    description:
      "A grand wedding spread with traditional Bangladeshi favourites, live stations and a full dessert table — perfect for receptions of 200+ guests.",
    images: [img("1519225421980-715cb0215aed"), img("1464366400600-7168b8af9bc3"), img("1465495976277-4387d4b0b4c6")],
    additionalInfo: "Includes serving staff, chafing dishes and table setup. Tasting session available before booking confirmation.",
    menuItems: menu([
      ["Mutton Kacchi Biryani", "Main Course", "Slow-cooked mutton layered with fragrant basmati"],
      ["Chicken Roast", "Main Course", "Whole chicken in rich yoghurt gravy"],
      ["Beef Rezala", "Main Course", "Mild white curry with whole spices"],
      ["Shami Kebab", "Appetizer", "Minced beef and lentil patties"],
      ["Borhani", "Beverage", "Spiced yoghurt drink"],
      ["Firni", "Dessert", "Chilled rice pudding in clay pots"],
      ["Sweet Paan", "Dessert", "Traditional after-meal paan"],
    ]),
  },
  {
    title: "Classic Holud & Mehndi Spread",
    category: "Wedding",
    pricePerPerson: 650,
    minGuests: 80,
    description:
      "Colourful holud-night favourites — fuchka and chaat counters, biryani and sweets — served family-style.",
    images: [img("1511795409834-ef04bbd61622"), img("1555244162-803834f70033")],
    additionalInfo: "Live fuchka counter included for 100+ guests.",
    menuItems: menu([
      ["Chicken Biryani", "Main Course", "Classic dhakaiya chicken biryani"],
      ["Fuchka Counter", "Appetizer", "Crispy shells with tamarind water"],
      ["Chotpoti", "Appetizer", "Spicy chickpea chaat"],
      ["Jilapi", "Dessert", "Hot syrup-soaked spirals"],
      ["Sweet Lassi", "Beverage", "Thick churned yoghurt drink"],
    ]),
  },
  {
    title: "Corporate Lunch Box Deluxe",
    category: "Corporate",
    pricePerPerson: 450,
    minGuests: 30,
    description:
      "Neat, individually packed premium lunch boxes for meetings, trainings and office events across the city.",
    images: [img("1511578314322-379afb476865"), img("1475721027785-f74eccf877e2")],
    additionalInfo: "Delivery included within the city. Vegetarian boxes available on request.",
    menuItems: menu([
      ["Grilled Chicken with Rice", "Main Course", "Herb-grilled chicken, pilaf and vegetables"],
      ["Garden Salad", "Appetizer", "Fresh seasonal salad with dressing"],
      ["Brownie", "Dessert", "Chocolate fudge brownie"],
      ["Cold Coffee", "Beverage", "Bottled cold coffee"],
    ]),
  },
  {
    title: "Executive Conference Buffet",
    category: "Corporate",
    pricePerPerson: 850,
    minGuests: 50,
    description:
      "A polished buffet for conferences and seminars with continental and local mains, plus tea/coffee service.",
    images: [img("1505373877841-8d25f7d46678"), img("1414235077428-338989a2e8c0")],
    additionalInfo: "Includes buffet setup, service staff and two tea/coffee breaks.",
    menuItems: menu([
      ["Beef Stroganoff with Butter Rice", "Main Course", "Creamy beef with herbed rice"],
      ["Thai Green Curry Chicken", "Main Course", "Coconut green curry with jasmine rice"],
      ["Spring Rolls", "Appetizer", "Vegetable spring rolls with sweet chilli"],
      ["Caramel Custard", "Dessert", "Baked egg custard"],
      ["Tea & Coffee Station", "Beverage", "Unlimited tea and coffee"],
    ]),
  },
  {
    title: "Kids Birthday Party Pack",
    category: "Birthday",
    pricePerPerson: 550,
    minGuests: 25,
    description:
      "Fun, kid-approved favourites with mini burgers, pasta and a colourful dessert corner. Parents love it too.",
    images: [img("1530103862676-de8c9debad1d"), img("1464349095431-e9a21285b5f3")],
    additionalInfo: "Birthday cake can be added; themed table decor available.",
    menuItems: menu([
      ["Mini Chicken Burgers", "Main Course", "Bite-size burgers with cheese"],
      ["Creamy White Sauce Pasta", "Main Course", "Kid-friendly cheesy pasta"],
      ["Chicken Nuggets", "Appetizer", "Crispy golden nuggets"],
      ["Cupcakes", "Dessert", "Assorted frosted cupcakes"],
      ["Fresh Orange Juice", "Beverage", "100% fresh-squeezed"],
    ]),
  },
  {
    title: "BBQ Night Under the Stars",
    category: "Outdoor",
    pricePerPerson: 950,
    minGuests: 40,
    description:
      "Live charcoal BBQ with kebabs, naan and salads — ideal for rooftop and garden evenings.",
    images: [img("1555939594-58d7cb561ad1"), img("1492684223066-81342ee5ff30")],
    additionalInfo: "Live grill station with chef included. Rooftop/garden setup support.",
    menuItems: menu([
      ["Chicken Tikka Kebab", "Main Course", "Charcoal-grilled spiced chicken"],
      ["Beef Seekh Kebab", "Main Course", "Hand-minced beef skewers"],
      ["Butter Naan", "Appetizer", "Tandoor-fresh naan"],
      ["Mint Raita & Salad", "Appetizer", "Cooling yoghurt dip and salad"],
      ["Kulfi Falooda", "Dessert", "Traditional kulfi with falooda"],
      ["Mint Lemonade", "Beverage", "Refreshing mint cooler"],
    ]),
  },
  {
    title: "Family Reunion Home Feast",
    category: "Family Gathering",
    pricePerPerson: 700,
    minGuests: 20,
    description:
      "Home-style comfort food for family reunions — polao, roast, dal and sweets, just like a family celebration.",
    images: [img("1529156069898-49953e39b3ac"), img("1551218808-94e220e084d2")],
    additionalInfo: "Served at your home or venue; crockery included.",
    menuItems: menu([
      ["Morog Polao", "Main Course", "Fragrant polao with chicken roast"],
      ["Beef Bhuna", "Main Course", "Slow-cooked spicy beef"],
      ["Mixed Vegetable & Dal", "Appetizer", "Seasonal vegetables with dal"],
      ["Roshogolla", "Dessert", "Soft spongy sweets"],
      ["Cha (Milk Tea)", "Beverage", "Strong brewed milk tea"],
    ]),
  },
  {
    title: "Elegant Anniversary Dinner",
    category: "Family Gathering",
    pricePerPerson: 1100,
    minGuests: 15,
    description:
      "An intimate plated dinner for anniversaries and milestone celebrations, with continental mains and fine desserts.",
    images: [img("1414235077428-338989a2e8c0"), img("1464366400600-7168b8af9bc3")],
    additionalInfo: "Plated service with dedicated waiter for up to 30 guests.",
    menuItems: menu([
      ["Grilled Salmon with Lemon Butter", "Main Course", "Served with mashed potato and greens"],
      ["Cream of Mushroom Soup", "Appetizer", "Velvety starter soup"],
      ["Tiramisu", "Dessert", "Classic Italian coffee dessert"],
      ["Sparkling Mocktail", "Beverage", "Celebration welcome drink"],
    ]),
  },
];

async function ensureAuthUser(
  name: string,
  email: string,
  password: string
): Promise<IUser> {
  // Clean up users created before the auth config fix, where BetterAuth stored
  // businessProfile as the string "{}" (breaks Mongoose validation).
  const cleanBusinessProfile = () =>
    User.updateOne(
      { email, businessProfile: { $type: "string" } },
      { $unset: { businessProfile: "" } }
    );
  await cleanBusinessProfile();
  let user = await User.findOne({ email });
  if (!user) {
    try {
      const res = await fetch(`${env.clientUrl}/api/auth/sign-up/email`, {
        method: "POST",
        // BetterAuth validates the Origin header (CSRF protection); server-side
        // fetch sends none by default, which returns 403.
        headers: { "Content-Type": "application/json", Origin: env.clientUrl },
        body: JSON.stringify({ name, email, password }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.warn(
          `[seed] Sign-up for ${email} returned ${res.status} (may already exist in auth). ${detail.slice(0, 200)}`
        );
      }
    } catch {
      throw new Error(
        `Could not reach the client at ${env.clientUrl}. Start the Next.js client first (BetterAuth sign-up creates seed users), then re-run npm run seed.`
      );
    }
    await cleanBusinessProfile();
    user = await User.findOne({ email });
  }
  if (!user) {
    throw new Error(
      `User ${email} was not created. Is the client running at ${env.clientUrl} with the same MONGODB_URI?`
    );
  }
  return user;
}

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(19, 0, 0, 0);
  return d;
}

async function main() {
  warnMissingEnv();
  if (!env.mongodbUri) throw new Error("MONGODB_URI is required for seeding.");
  await mongoose.connect(env.mongodbUri);
  console.log("[seed] Connected to MongoDB");

  // Categories (upsert by slug)
  const categoryByName = new Map<string, mongoose.Types.ObjectId>();
  for (const c of CATEGORIES) {
    const slug = slugify(c.name);
    const doc = await Category.findOneAndUpdate(
      { slug },
      { ...c, slug, isActive: true },
      { upsert: true, new: true }
    );
    categoryByName.set(c.name, doc._id);
  }
  console.log(`[seed] Categories ready: ${CATEGORIES.length}`);

  // Users via BetterAuth sign-up, then role/profile in DB
  const admin = await ensureAuthUser("CaterPro Admin", "admin@caterpro.com", "Admin@12345");
  admin.role = "admin";
  admin.isActive = true;
  await admin.save();

  const manager = await ensureAuthUser("Arif Rahman", "manager@caterpro.com", "Manager@12345");
  manager.role = "manager";
  manager.isActive = true;
  manager.phone = "01712345678";
  manager.businessProfile = {
    businessName: "Arif's Royal Catering",
    description:
      "Premium catering for weddings, corporate events and family celebrations across Chattogram and Dhaka since 2015.",
    contactNumber: "01712345678",
    address: "Jubilee Road, Reazuddin Bazar, Chattogram",
    businessImage: img("1555244162-803834f70033"),
  };
  await manager.save();

  const customer = await ensureAuthUser("Nusrat Jahan", "customer@caterpro.com", "Customer@12345");
  customer.role = "customer";
  customer.isActive = true;
  customer.phone = "01812345678";
  await customer.save();
  console.log("[seed] Users ready: admin@caterpro.com, manager@caterpro.com, customer@caterpro.com");

  // Packages (upsert by title)
  const packageByTitle = new Map<string, InstanceType<typeof Package>>();
  for (const p of PACKAGES) {
    const doc = await Package.findOneAndUpdate(
      { title: p.title },
      {
        title: p.title,
        description: p.description,
        images: p.images,
        pricePerPerson: p.pricePerPerson,
        minGuests: p.minGuests,
        menuItems: p.menuItems,
        additionalInfo: p.additionalInfo,
        categoryId: categoryByName.get(p.category),
        managerId: manager._id,
        isAvailable: true,
        isPublished: true,
        isArchived: false,
      },
      { upsert: true, new: true }
    );
    packageByTitle.set(p.title, doc);
  }
  console.log(`[seed] Packages ready: ${PACKAGES.length}`);

  // Sample bookings across statuses/months (upsert by bookingCode)
  const samples: {
    code: string;
    title: string;
    eventType: string;
    eventDate: Date;
    location: string;
    guests: number;
    bookingStatus: string;
    paymentStatus: string;
    review?: { rating: number; comment: string };
    createdDaysAgo: number;
  }[] = [
    {
      code: "CP-SEED-001",
      title: "Royal Wedding Feast",
      eventType: "Wedding Reception",
      eventDate: daysFromNow(-45),
      location: "GEC Convention Centre, Chattogram",
      guests: 350,
      bookingStatus: "Completed",
      paymentStatus: "Paid",
      review: {
        rating: 5,
        comment: "The kacchi biryani was outstanding and service was flawless. Our guests are still talking about the food!",
      },
      createdDaysAgo: 75,
    },
    {
      code: "CP-SEED-002",
      title: "Corporate Lunch Box Deluxe",
      eventType: "Corporate Training",
      eventDate: daysFromNow(-20),
      location: "Agrabad, Chattogram",
      guests: 60,
      bookingStatus: "Completed",
      paymentStatus: "Paid",
      review: {
        rating: 4,
        comment: "Neat packaging, delivered on time, tasty food. Will order again for our next training.",
      },
      createdDaysAgo: 30,
    },
    {
      code: "CP-SEED-003",
      title: "BBQ Night Under the Stars",
      eventType: "Birthday",
      eventDate: daysFromNow(-5),
      location: "Rooftop, Khulshi, Chattogram",
      guests: 50,
      bookingStatus: "Completed",
      paymentStatus: "Pending", // Completed + unpaid = Awaiting Payment
      createdDaysAgo: 15,
    },
    {
      code: "CP-SEED-004",
      title: "Classic Holud & Mehndi Spread",
      eventType: "Holud Night",
      eventDate: daysFromNow(12),
      location: "Community Hall, Halishahar, Chattogram",
      guests: 120,
      bookingStatus: "Confirmed",
      paymentStatus: "Pending",
      createdDaysAgo: 3,
    },
    {
      code: "CP-SEED-005",
      title: "Kids Birthday Party Pack",
      eventType: "Birthday",
      eventDate: daysFromNow(9),
      location: "Home, Panchlaish, Chattogram",
      guests: 40,
      bookingStatus: "Pending",
      paymentStatus: "Pending",
      createdDaysAgo: 1,
    },
    {
      code: "CP-SEED-006",
      title: "Family Reunion Home Feast",
      eventType: "Family Gathering",
      eventDate: daysFromNow(-80),
      location: "Home, Jamal Khan, Chattogram",
      guests: 45,
      bookingStatus: "Completed",
      paymentStatus: "Paid",
      review: {
        rating: 5,
        comment: "Tasted just like home cooking. The morog polao reminded everyone of Eid at grandmother's house.",
      },
      createdDaysAgo: 95,
    },
  ];

  for (const s of samples) {
    const pkg = packageByTitle.get(s.title)!;
    const totalAmount = computeTotal(pkg.pricePerPerson, s.guests);
    const createdAt = daysFromNow(-s.createdDaysAgo);
    const booking = await Booking.findOneAndUpdate(
      { bookingCode: s.code },
      {
        bookingCode: s.code,
        customerId: customer._id,
        managerId: manager._id,
        packageId: pkg._id,
        packageSnapshot: {
          title: pkg.title,
          pricePerPerson: pkg.pricePerPerson,
          menuItems: pkg.menuItems,
        },
        eventType: s.eventType,
        eventDate: s.eventDate,
        location: s.location,
        guestCount: s.guests,
        totalAmount,
        bookingStatus: s.bookingStatus,
        paymentStatus: s.paymentStatus,
        review: s.review
          ? { ...s.review, createdAt: daysFromNow(-(s.createdDaysAgo - 5)) }
          : undefined,
        flagged: false,
        createdAt,
        updatedAt: createdAt,
      },
      { upsert: true, new: true, timestamps: false }
    );

    if (s.paymentStatus === "Paid") {
      const paidAt = new Date(s.eventDate.getTime() + 24 * 60 * 60 * 1000);
      await Transaction.findOneAndUpdate(
        { tran_id: `SEED-${s.code}` },
        {
          tran_id: `SEED-${s.code}`,
          bookingId: booking._id,
          customerId: customer._id,
          managerId: manager._id,
          amount: totalAmount,
          currency: "BDT",
          gateway: "SSLCommerz",
          method: "bKash",
          status: "Paid",
          verifiedAt: paidAt,
          createdAt: paidAt,
          updatedAt: paidAt,
        },
        { upsert: true, new: true, timestamps: false }
      );
    }
  }
  console.log(`[seed] Sample bookings ready: ${samples.length} (incl. Completed+Paid w/ reviews, Awaiting Payment, Confirmed, Pending)`);

  await mongoose.disconnect();
  console.log("[seed] Done.");
}

main().catch(async (err) => {
  console.error("[seed] Failed:", (err as Error).message);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
