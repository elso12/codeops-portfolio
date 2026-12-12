import { hash } from '@node-rs/argon2';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrismaClient,
  StockMovementType,
  UserRole,
} from '@prisma/client';

const prisma = new PrismaClient();

async function seedUser(
  email: string,
  passwordHash: string,
  role: UserRole,
  customerProfile?: { fullName: string; phone: string; city: string; subCity: string; streetLine: string },
): Promise<string> {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return existing.id;
  }

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      role,
      customer: customerProfile
        ? {
            create: {
              fullName: customerProfile.fullName,
              phone: customerProfile.phone,
              addresses: {
                create: {
                  label: 'Home',
                  city: customerProfile.city,
                  subCity: customerProfile.subCity,
                  streetLine: customerProfile.streetLine,
                  phone: customerProfile.phone,
                  isDefault: true,
                },
              },
              cart: { create: {} },
            },
          }
        : undefined,
    },
  });

  return user.id;
}

async function main(): Promise<void> {
  const defaultPassword = await hash('Sheger@2026!', {
    algorithm: 2, // Argon2id
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const adminId = await seedUser(
    'admin@sheger.et',
    defaultPassword,
    UserRole.ADMIN,
  );
  const invManagerId = await seedUser(
    'inventory@sheger.et',
    defaultPassword,
    UserRole.INVENTORY_MANAGER,
  );
  const orderManagerId = await seedUser(
    'orders@sheger.et',
    defaultPassword,
    UserRole.ORDER_MANAGER,
  );

  const abebeUserId = await seedUser(
    'abebe@sheger.et',
    defaultPassword,
    UserRole.CUSTOMER,
    {
      fullName: 'Abebe Bikila',
      phone: '+251911223344',
      city: 'Addis Ababa',
      subCity: 'Bole',
      streetLine: 'Bole Medhanialem, House 104',
    },
  );

  const tigistUserId = await seedUser(
    'tigist@sheger.et',
    defaultPassword,
    UserRole.CUSTOMER,
    {
      fullName: 'Tigist Haile',
      phone: '+251922334455',
      city: 'Addis Ababa',
      subCity: 'Yeka',
      streetLine: 'Kazanchis, Street 12',
    },
  );

  const electronics = await prisma.category.upsert({
    where: { slug: 'electronics' },
    update: {},
    create: { name: 'Electronics', slug: 'electronics' },
  });

  const phones = await prisma.category.upsert({
    where: { slug: 'smartphones' },
    update: {},
    create: {
      name: 'Smartphones',
      slug: 'smartphones',
      parentId: electronics.id,
    },
  });

  const fashion = await prisma.category.upsert({
    where: { slug: 'fashion' },
    update: {},
    create: { name: 'Fashion', slug: 'fashion' },
  });

  const coffee = await prisma.category.upsert({
    where: { slug: 'coffee-spices' },
    update: {},
    create: { name: 'Coffee & Spices', slug: 'coffee-spices' },
  });

  const productsData = [
    {
      sku: 'SHG-COF-001',
      name: 'Yirgacheffe Washed Specialty Coffee 500g',
      slug: 'yirgacheffe-washed-coffee-500g',
      description: 'Single-origin floral and citrus notes from Gedeb, Yirgacheffe.',
      priceMinor: 85000,
      categoryId: coffee.id,
      stock: 40,
    },
    {
      sku: 'SHG-COF-002',
      name: 'Sidama Guji Natural Roast 1kg',
      slug: 'sidama-guji-natural-roast-1kg',
      description: 'Sun-dried berry-forward Ethiopian highland coffee.',
      priceMinor: 165000,
      categoryId: coffee.id,
      stock: 25,
    },
    {
      sku: 'SHG-SPC-003',
      name: 'Organic Berbere Spice Blend 500g',
      slug: 'organic-berbere-spice-blend-500g',
      description: 'Traditional sun-dried chili and aromatic spice mix.',
      priceMinor: 42000,
      categoryId: coffee.id,
      stock: 60,
    },
    {
      sku: 'SHG-SPC-004',
      name: 'Korerima Black Cardamom 250g',
      slug: 'korerima-black-cardamom-250g',
      description: 'Aromatic Ethiopian false cardamom pods for traditional dishes.',
      priceMinor: 55000,
      categoryId: coffee.id,
      stock: 30,
    },
    {
      sku: 'SHG-FSH-005',
      name: 'Handwoven Cotton Netela Scarf',
      slug: 'handwoven-cotton-netela-scarf',
      description: 'Lightweight artisanal Ethiopian cotton scarf with tibeb border.',
      priceMinor: 195000,
      categoryId: fashion.id,
      stock: 18,
    },
    {
      sku: 'SHG-FSH-006',
      name: 'Addis Leather Chelsea Boots',
      slug: 'addis-leather-chelsea-boots',
      description: 'Full-grain Ethiopian leather handcrafted boots.',
      priceMinor: 540000,
      categoryId: fashion.id,
      stock: 12,
    },
    {
      sku: 'SHG-FSH-007',
      name: 'Canvas & Leather Weekender Tote',
      slug: 'canvas-leather-weekender-tote',
      description: 'Durable everyday carryall with brass hardware.',
      priceMinor: 320000,
      categoryId: fashion.id,
      stock: 20,
    },
    {
      sku: 'SHG-PHN-008',
      name: 'Sheger Pro 5G Smartphone 128GB',
      slug: 'sheger-pro-5g-smartphone-128gb',
      description: '6.5-inch AMOLED display, 5000mAh battery, dual SIM.',
      priceMinor: 2450000,
      categoryId: phones.id,
      stock: 8,
    },
    {
      sku: 'SHG-ELC-009',
      name: 'Noise-Cancelling Wireless Earbuds',
      slug: 'noise-cancelling-wireless-earbuds',
      description: '32-hour battery life with USB-C fast charging case.',
      priceMinor: 480000,
      categoryId: electronics.id,
      stock: 22,
    },
    {
      sku: 'SHG-ELC-010',
      name: '20000mAh Solar Power Bank',
      slug: '20000mah-solar-power-bank',
      description: 'Dual USB-C PD fast charger built for travel.',
      priceMinor: 390000,
      categoryId: electronics.id,
      stock: 15,
    },
  ];

  for (const item of productsData) {
    const existing = await prisma.product.findUnique({
      where: { sku: item.sku },
    });
    if (existing) {
      continue;
    }

    const product = await prisma.product.create({
      data: {
        sku: item.sku,
        name: item.name,
        slug: item.slug,
        description: item.description,
        priceMinor: item.priceMinor,
        categoryId: item.categoryId,
        inventory: {
          create: {
            onHand: item.stock,
            reserved: 0,
            reorderAt: 5,
          },
        },
        stockMovements: {
          create: {
            actorUserId: invManagerId ?? adminId,
            type: StockMovementType.RESTOCK,
            deltaOnHand: item.stock,
            deltaReserved: 0,
            reason: 'Initial seed stock',
          },
        },
      },
    });
    void product;
  }

  const abebeCustomer = await prisma.customer.findUnique({
    where: { userId: abebeUserId },
    include: { addresses: true },
  });
  const tigistCustomer = await prisma.customer.findUnique({
    where: { userId: tigistUserId },
    include: { addresses: true },
  });
  const coffeeProd = await prisma.product.findUnique({
    where: { sku: 'SHG-COF-001' },
  });
  const spiceProd = await prisma.product.findUnique({
    where: { sku: 'SHG-SPC-003' },
  });

  if (
    abebeCustomer?.addresses[0] &&
    tigistCustomer?.addresses[0] &&
    coffeeProd &&
    spiceProd
  ) {
    const shippingFeeMinor = 15000;
    const seededOrders = [
      {
        orderNumber: 'SHG-SEED-0001',
        customerId: abebeCustomer.id,
        addressId: abebeCustomer.addresses[0].id,
        status: OrderStatus.PENDING,
        paymentMethod: PaymentMethod.TELEBIRR,
        paymentStatus: PaymentStatus.PENDING,
        product: coffeeProd,
        quantity: 1,
        verifiedByUserId: null,
        reserveStock: true,
      },
      {
        orderNumber: 'SHG-SEED-0002',
        customerId: abebeCustomer.id,
        addressId: abebeCustomer.addresses[0].id,
        status: OrderStatus.CONFIRMED,
        paymentMethod: PaymentMethod.COD,
        paymentStatus: PaymentStatus.PENDING,
        product: spiceProd,
        quantity: 2,
        verifiedByUserId: null,
        reserveStock: true,
      },
      {
        orderNumber: 'SHG-SEED-0003',
        customerId: tigistCustomer.id,
        addressId: tigistCustomer.addresses[0].id,
        status: OrderStatus.DELIVERED,
        paymentMethod: PaymentMethod.TELEBIRR,
        paymentStatus: PaymentStatus.COMPLETED,
        product: coffeeProd,
        quantity: 1,
        verifiedByUserId: orderManagerId,
        reserveStock: false,
      },
      {
        orderNumber: 'SHG-SEED-0004',
        customerId: tigistCustomer.id,
        addressId: tigistCustomer.addresses[0].id,
        status: OrderStatus.CANCELLED,
        paymentMethod: PaymentMethod.CBE_BIRR,
        paymentStatus: PaymentStatus.FAILED,
        product: spiceProd,
        quantity: 1,
        verifiedByUserId: null,
        reserveStock: false,
      },
    ];

    for (const o of seededOrders) {
      const exists = await prisma.order.findUnique({
        where: { orderNumber: o.orderNumber },
      });
      if (exists) {
        continue;
      }

      const subtotalMinor = o.product.priceMinor * o.quantity;
      const totalMinor = subtotalMinor + shippingFeeMinor;

      await prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            orderNumber: o.orderNumber,
            customerId: o.customerId,
            addressId: o.addressId,
            status: o.status,
            paymentMethod: o.paymentMethod,
            paymentStatus: o.paymentStatus,
            subtotalMinor,
            shippingFeeMinor,
            totalMinor,
            items: {
              create: {
                productId: o.product.id,
                productName: o.product.name,
                sku: o.product.sku,
                quantity: o.quantity,
                unitPriceMinor: o.product.priceMinor,
                lineTotalMinor: subtotalMinor,
              },
            },
            payments: {
              create: {
                method: o.paymentMethod,
                status: o.paymentStatus,
                amountMinor: totalMinor,
                verifiedByUserId: o.verifiedByUserId,
                verifiedAt: o.verifiedByUserId ? new Date() : null,
              },
            },
          },
        });

        if (o.reserveStock) {
          await tx.inventory.update({
            where: { productId: o.product.id },
            data: { reserved: { increment: o.quantity } },
          });
          await tx.stockMovement.create({
            data: {
              productId: o.product.id,
              actorUserId: adminId,
              type: StockMovementType.RESERVE,
              deltaOnHand: 0,
              deltaReserved: o.quantity,
              reason: `Seed reservation for ${o.orderNumber}`,
              referenceId: order.id,
            },
          });
        }
      });
    }
  }
}

main()
  .catch((err) => {
    process.stderr.write(`Seed failed: ${String(err)}\n`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
