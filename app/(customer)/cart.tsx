import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  BackHandler,
  Modal,
  TextInput,
  ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useCartStore } from '@/features/cart/cartStore';
import { useLanguage } from '@/hooks/useLanguage';
import { Button } from '@/components/ui/Button';
import { apiGet, apiPost } from '@/api/client';
import { getServices } from '@/api/bookings';
import { getPublicMediaUrl } from '@/utils/media';

export default function CartScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { t } = useLanguage();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(customer)/home');
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      handleBack();
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, []);

  const { items, removeItem, addItem, deleteItem, clearCart, getTotalCount, getTotalPrice } = useCartStore();
  const totalCount = getTotalCount();
  const itemTotal = getTotalPrice();

  // Fetch catalog services to resolve service images & populate "People also take"
  const { data: catalogData } = useQuery({
    queryKey: ['services-catalog-cart'],
    queryFn: getServices,
    staleTime: 5 * 60 * 1000,
  });

  const { imageMap, suggestions, primaryCategoryName } = useMemo(() => {
    const categories: any[] = catalogData?.categories || [];
    const map = new Map<string, string>();
    const allItems: any[] = [];
    const cartIds = new Set(items.map((i) => i.id));
    const cartCategoryIds = new Set(items.map((i) => i.category_id).filter(Boolean));

    for (const cat of categories) {
      const catImg = getPublicMediaUrl(cat.icon_url || cat.image_url, 'service-images') || '';
      const catItems: any[] = cat.service_items || cat.items || [];
      for (const s of catItems) {
        const img =
          getPublicMediaUrl(s.icon_url || s.image_url || s.photo_url, 'service-images') ||
          catImg ||
          '';
        if (img) map.set(s.id, img);
        if (!cartIds.has(s.id)) {
          allItems.push({
            id: s.id,
            name: s.name,
            description: s.description || '',
            base_price: Number(s.base_price || 0),
            estimated_mins: s.estimated_mins,
            category_id: cat.id,
            category_name: cat.name,
            image_url: img || null,
            rating: s.rating,
            sameCategory: cartCategoryIds.has(cat.id),
          });
        }
      }
    }

    // Prioritize same-category add-ons first
    allItems.sort((a, b) => Number(b.sameCategory) - Number(a.sameCategory));

    const firstCatName =
      items.find((i) => i.category_name)?.category_name ||
      (items.length === 1 ? items[0].name : 'Selected Services');

    return {
      imageMap: map,
      suggestions: allItems.slice(0, 10),
      primaryCategoryName: firstCatName,
    };
  }, [catalogData, items]);

  const { data: pricingData } = useQuery({
    queryKey: ['cart-pricing-breakdown', itemTotal, totalCount],
    queryFn: async () => {
      return apiPost<any>('/api/pricing/calculate', { serviceAmount: itemTotal, itemCount: totalCount });
    },
    enabled: itemTotal > 0,
  });

  const comboDiscount = pricingData ? Number(pricingData.comboDiscount || 0) : 0;
  const comboDiscountLabel = pricingData?.comboDiscountLabel || 'Combo Savings';
  const isPlatformFeeEnabled = pricingData ? pricingData.platformFeeEnabled : true;
  const platformFee = pricingData ? Number(pricingData.platformFee || 0) : Math.round(Math.max(0, itemTotal - comboDiscount) * 0.10);
  const platformFeeLabel = pricingData?.platformFeeLabel || 'Platform Fee';
  const isTaxEnabled = pricingData ? pricingData.taxEnabled : true;
  const taxes = pricingData ? Number(pricingData.taxAmount || 0) : Math.round(Math.max(0, itemTotal - comboDiscount) * 0.05);
  const taxLabel = pricingData?.taxLabel || `${t('bookings.feeTaxes')} (5%)`;
  const subtotalBeforePromo = Math.max(
    0,
    itemTotal - comboDiscount + (isPlatformFeeEnabled ? platformFee : 0) + (isTaxEnabled ? taxes : 0)
  );

  // Offers & Coupons state
  const [couponsModalVisible, setCouponsModalVisible] = useState(false);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<any>(null);
  const [applyingCode, setApplyingCode] = useState<string | null>(null);
  const [promoError, setPromoError] = useState('');

  const { data: offersData, isLoading: offersLoading } = useQuery({
    queryKey: ['cart-promo-offers', Math.round(subtotalBeforePromo)],
    queryFn: async () => {
      return apiGet<{ offers: any[] }>(`/api/customer/promo-validate?order_amount=${subtotalBeforePromo}`);
    },
    enabled: itemTotal > 0,
  });

  const offers: any[] = offersData?.offers || [];
  const bestEligibleOffer = offers.find((o) => o.is_eligible) || null;
  const nextLockedOffer = !bestEligibleOffer ? offers[0] || null : null;

  const couponDiscount = appliedPromo ? Number(appliedPromo.discount_amount || 0) : 0;
  const grandTotal = Number(Math.max(0, subtotalBeforePromo - couponDiscount).toFixed(2));

  useEffect(() => {
    if (itemTotal === 0 && appliedPromo) {
      setAppliedPromo(null);
      setPromoError('');
    }
  }, [itemTotal, appliedPromo]);

  const handleApplyPromo = async (codeOverride?: string) => {
    const code = (codeOverride ?? promoCodeInput).trim().toUpperCase();
    if (!code) return;
    setPromoError('');
    setApplyingCode(code);
    try {
      const res = await apiPost<any>('/api/customer/promo-validate', {
        code,
        order_amount: subtotalBeforePromo,
      });
      if (res && res.valid && res.discount_amount !== undefined) {
        setAppliedPromo(res);
        setPromoCodeInput('');
        setCouponsModalVisible(false);
      } else {
        setPromoError(res?.error || 'Invalid or ineligible promo code');
      }
    } catch (err: any) {
      setPromoError(err?.response?.data?.error || err?.message || 'Invalid or ineligible promo code');
    } finally {
      setApplyingCode(null);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoError('');
  };

  const handleClearCart = () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to remove all items from your cart?')) {
        clearCart();
      }
    } else {
      Alert.alert(
        t('bookings.clearCart'),
        'Are you sure you want to remove all items from your cart?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Clear', style: 'destructive', onPress: clearCart },
        ]
      );
    }
  };

  const handleProceedToCheckout = () => {
    if (items.length === 0) return;
    const primaryItem = items[0];
    router.push({
      pathname: '/(customer)/bookings/create',
      params: {
        serviceId: primaryItem.id,
        checkout: 'true',
        from: 'cart',
        ...(appliedPromo?.code ? { promoCode: appliedPromo.code } : {}),
      },
    } as any);
  };

  const handleAddMoreServices = () => {
    if (from === 'catalog' && router.canGoBack()) {
      router.back();
    } else {
      router.push('/(customer)/bookings/create' as any);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-white" edges={['top']}>
      {/* Clean Header (matches reference layout) */}
      <View className="px-4 py-3.5 flex-row items-center justify-between bg-white border-b border-slate-100">
        <View className="flex-row items-center flex-1">
          <TouchableOpacity
            onPress={handleBack}
            activeOpacity={0.75}
            className="w-9 h-9 rounded-full justify-center items-center mr-2"
          >
            <Ionicons name="arrow-back" size={22} color="#1E1535" />
          </TouchableOpacity>
          <View>
            <Text className="text-[#1E1535] text-lg font-extrabold">Your cart</Text>
            {totalCount > 0 && (
              <Text className="text-slate-500 text-[11px] font-medium">
                {totalCount} {totalCount === 1 ? t('bookings.itemInCart') : t('bookings.itemsInCart')}
              </Text>
            )}
          </View>
        </View>

        {totalCount > 0 && (
          <TouchableOpacity
            onPress={handleClearCart}
            activeOpacity={0.8}
            className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200"
          >
            <Text className="text-rose-600 text-xs font-bold">{t('bookings.clearCart')}</Text>
          </TouchableOpacity>
        )}
      </View>

      {items.length === 0 ? (
        <View className="flex-1 justify-center items-center px-8 bg-[#F8F7FC]">
          <View className="w-24 h-24 rounded-full bg-[#F0EBFB] border border-[#D8CEF6] justify-center items-center mb-5">
            <Ionicons name="cart-outline" size={48} color="#3C01A7" />
          </View>
          <Text className="text-text-primary text-xl font-black mb-2 text-center">
            {t('bookings.emptyCartTitle')}
          </Text>
          <Text className="text-text-secondary text-xs text-center leading-5 mb-8 max-w-[280px]">
            {t('bookings.emptyCartSubtitle')}
          </Text>
          <Button
            label={t('bookings.exploreServices')}
            variant="primary"
            size="md"
            onPress={handleAddMoreServices}
            className="w-full max-w-[260px]"
          />
        </View>
      ) : (
        <View className="flex-1">
          <ScrollView
            className="flex-1 bg-white"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 110 }}
          >
            {/* 1. Cart Items Section (clean flat layout matching 2nd screenshot, no "Edit package") */}
            <View className="px-5 pt-5 pb-4 bg-white">
              <Text className="text-[#1E1535] text-base font-black mb-4">
                {primaryCategoryName}
              </Text>

              {items.map((item, idx) => {
                const imgUri = item.image_url || imageMap.get(item.id) || null;
                return (
                  <View
                    key={item.id}
                    className={`${idx > 0 ? 'pt-4 mt-4 border-t border-slate-100' : ''}`}
                  >
                    <View className="flex-row items-center">
                      {/* Service Image Thumbnail */}
                      {imgUri ? (
                        <Image
                          source={{ uri: imgUri }}
                          className="w-12 h-12 rounded-xl bg-slate-100 mr-3"
                          resizeMode="cover"
                        />
                      ) : (
                        <View className="w-12 h-12 rounded-xl bg-[#F0EBFB] border border-[#D8CEF6] items-center justify-center mr-3">
                          <Ionicons name="construct-outline" size={20} color="#3C01A7" />
                        </View>
                      )}

                      {/* Service Name */}
                      <Text
                        className="flex-1 text-[#1E1535] text-sm font-semibold leading-5 pr-2"
                        numberOfLines={2}
                      >
                        {item.name}
                      </Text>

                      {/* Quantity Stepper Pill */}
                      <View className="flex-row items-center bg-[#F6F2FF] border border-[#C4B5FD] rounded-lg px-1.5 py-1 mr-3">
                        <TouchableOpacity
                          onPress={() => removeItem(item.id)}
                          activeOpacity={0.75}
                          className="w-6 h-6 items-center justify-center"
                        >
                          <Ionicons name="remove" size={14} color="#5B21B6" />
                        </TouchableOpacity>
                        <Text className="text-[#5B21B6] text-xs font-extrabold px-2">
                          {item.quantity}
                        </Text>
                        <TouchableOpacity
                          onPress={() => addItem(item)}
                          activeOpacity={0.75}
                          className="w-6 h-6 items-center justify-center"
                        >
                          <Ionicons name="add" size={14} color="#5B21B6" />
                        </TouchableOpacity>
                      </View>

                      {/* Line Price */}
                      <Text className="text-[#1E1535] text-sm font-bold min-w-[44px] text-right">
                        ₹{item.base_price * item.quantity}
                      </Text>
                    </View>

                    {/* Compact Summary Bullet Row + Delete */}
                    <View className="flex-row items-center justify-between mt-2 pl-[60px]">
                      <Text className="text-slate-500 text-xs flex-1" numberOfLines={1}>
                        • {item.name} x{item.quantity}
                        {item.estimated_mins ? ` • ${item.estimated_mins} mins` : ''}
                      </Text>
                      <TouchableOpacity
                        onPress={() => deleteItem(item.id)}
                        activeOpacity={0.7}
                        className="pl-3 py-0.5"
                      >
                        <Ionicons name="trash-outline" size={15} color="#DC2626" />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}

              {/* Dotted divider + Add more items */}
              <View className="border-b border-dashed border-slate-200 my-4" />

              <TouchableOpacity
                onPress={handleAddMoreServices}
                activeOpacity={0.75}
                className="flex-row items-center py-1"
              >
                <Ionicons name="add-circle-outline" size={19} color="#5B21B6" style={{ marginRight: 6 }} />
                <Text className="text-[#5B21B6] text-sm font-bold">Add more items</Text>
              </TouchableOpacity>
            </View>

            {/* Section Separator */}
            {suggestions.length > 0 && (
              <>
                <View className="h-2 bg-[#F4F2FA]" />

                {/* 2. People also take (Horizontal Carousel with images + Add pill) */}
                <View className="py-5 bg-white">
                  <Text className="text-[#1E1535] text-base font-black px-5 mb-3.5">
                    People also take
                  </Text>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
                  >
                    {suggestions.map((svc) => (
                      <View key={svc.id} className="w-[136px]">
                        {svc.image_url ? (
                          <Image
                            source={{ uri: svc.image_url }}
                            className="w-[136px] h-[126px] rounded-2xl bg-slate-100 mb-2"
                            resizeMode="cover"
                          />
                        ) : (
                          <View className="w-[136px] h-[126px] rounded-2xl bg-[#F0EBFB] border border-[#D8CEF6] items-center justify-center mb-2">
                            <Ionicons name="construct-outline" size={30} color="#3C01A7" />
                          </View>
                        )}

                        <Text
                          className="text-[#1E1535] text-xs font-semibold leading-4 min-h-[32px]"
                          numberOfLines={2}
                        >
                          {svc.name}
                        </Text>

                        {svc.rating ? (
                          <View className="flex-row items-center mt-1">
                            <Ionicons name="star" size={11} color="#1E1535" />
                            <Text className="text-slate-600 text-[11px] font-medium ml-1">
                              {Number(svc.rating).toFixed(2)}
                            </Text>
                          </View>
                        ) : null}

                        <View className="flex-row items-center justify-between mt-2">
                          <Text className="text-[#1E1535] text-xs font-extrabold">
                            ₹{svc.base_price}
                          </Text>
                          <TouchableOpacity
                            onPress={() =>
                              addItem({
                                id: svc.id,
                                name: svc.name,
                                description: svc.description,
                                base_price: svc.base_price,
                                estimated_mins: svc.estimated_mins,
                                category_id: svc.category_id,
                                category_name: svc.category_name,
                                image_url: svc.image_url,
                              })
                            }
                            activeOpacity={0.8}
                            className="px-4 py-1.5 rounded-lg bg-white border border-[#C4B5FD]"
                          >
                            <Text className="text-[#5B21B6] text-xs font-bold">Add</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </>
            )}

            {/* Section Separator */}
            <View className="h-2 bg-[#F4F2FA]" />

            {/* 3. Extra Savings / Coupons and offers */}
            <View className="bg-white">
              <View className="bg-[#FFFBEB] px-5 pt-4 pb-3.5 border-b border-amber-100">
                <Text className="text-[#1E1535] text-sm font-black mb-2.5">Extra Savings</Text>

                {appliedPromo ? (
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center flex-1">
                      <View className="w-7 h-7 rounded-full bg-emerald-100 border border-emerald-300 items-center justify-center mr-2.5">
                        <Ionicons name="checkmark-circle" size={16} color="#059669" />
                      </View>
                      <Text className="text-[#1E1535] text-xs font-extrabold flex-1" numberOfLines={1}>
                        <Text className="text-emerald-700 font-black">{appliedPromo.code}</Text> applied • Saved ₹{couponDiscount}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={handleRemovePromo}
                      activeOpacity={0.8}
                      className="px-3.5 py-1.5 rounded-lg bg-white border border-rose-200"
                    >
                      <Text className="text-rose-600 text-[11px] font-black uppercase">Remove</Text>
                    </TouchableOpacity>
                  </View>
                ) : bestEligibleOffer ? (
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center flex-1">
                      <View className="w-7 h-7 rounded-full bg-amber-300 border border-amber-400 items-center justify-center mr-2.5">
                        <Text className="text-amber-900 text-xs font-black">₹</Text>
                      </View>
                      <Text className="text-[#1E1535] text-xs font-bold flex-1" numberOfLines={1}>
                        Save <Text className="text-emerald-700 font-black">₹{bestEligibleOffer.estimated_discount}</Text> on this order
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleApplyPromo(bestEligibleOffer.code)}
                      disabled={applyingCode === bestEligibleOffer.code}
                      activeOpacity={0.8}
                      className="px-4 py-1.5 rounded-lg bg-white border border-slate-300"
                    >
                      {applyingCode === bestEligibleOffer.code ? (
                        <ActivityIndicator size="small" color="#3C01A7" />
                      ) : (
                        <Text className="text-[#1E1535] text-[11px] font-black uppercase tracking-wider">APPLY</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center flex-1">
                      <View className="w-7 h-7 rounded-full bg-amber-200 border border-amber-300 items-center justify-center mr-2.5">
                        <Text className="text-amber-900 text-xs font-black">₹</Text>
                      </View>
                      <Text className="text-[#1E1535] text-xs font-semibold flex-1" numberOfLines={2}>
                        {nextLockedOffer
                          ? `Add ₹${nextLockedOffer.amount_needed} more to save ₹${nextLockedOffer.estimated_discount}`
                          : offersLoading
                            ? 'Checking available offers...'
                            : 'Apply a coupon code to save on this order'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setPromoError('');
                        setCouponsModalVisible(true);
                      }}
                      activeOpacity={0.8}
                      className="px-3.5 py-1.5 rounded-lg bg-white border border-slate-300"
                    >
                      <Text className="text-[#1E1535] text-[11px] font-black uppercase tracking-wider">VIEW</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <TouchableOpacity
                onPress={() => {
                  setPromoError('');
                  setCouponsModalVisible(true);
                }}
                activeOpacity={0.75}
                className="px-5 py-4 flex-row items-center justify-between bg-white"
              >
                <View className="flex-row items-center flex-1">
                  <View className="w-7 h-7 rounded-lg bg-amber-100 items-center justify-center mr-2.5">
                    <Ionicons name="pricetag" size={15} color="#B45309" />
                  </View>
                  <Text className="text-[#1E1535] text-xs font-extrabold flex-1">
                    Coupons and offers{offers.length > 0 ? ` (${offers.length})` : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#584F75" />
              </TouchableOpacity>
            </View>

            {/* Section Separator */}
            <View className="h-2 bg-[#F4F2FA]" />

            {/* 4. Payment Summary */}
            <View className="px-5 py-5 bg-white">
              <Text className="text-[#1E1535] text-sm font-black uppercase tracking-wider mb-3.5">
                {t('bookings.paymentSummary')}
              </Text>

              <View className="flex-row justify-between mb-2.5">
                <Text className="text-slate-600 text-xs font-medium">{t('bookings.itemTotal')}</Text>
                <Text className="text-[#1E1535] text-xs font-bold">₹{itemTotal}</Text>
              </View>

              {comboDiscount > 0 && (
                <View className="flex-row justify-between items-center mb-2.5 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                  <View className="flex-row items-center">
                    <Ionicons name="pricetag" size={13} color="#059669" style={{ marginRight: 5 }} />
                    <Text className="text-emerald-800 text-xs font-bold">{comboDiscountLabel}</Text>
                  </View>
                  <Text className="text-emerald-700 text-xs font-black">-₹{comboDiscount}</Text>
                </View>
              )}

              {couponDiscount > 0 && appliedPromo && (
                <View className="flex-row justify-between items-center mb-2.5 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                  <View className="flex-row items-center">
                    <Ionicons name="pricetag" size={13} color="#059669" style={{ marginRight: 5 }} />
                    <Text className="text-emerald-800 text-xs font-bold">Coupon ({appliedPromo.code})</Text>
                  </View>
                  <Text className="text-emerald-700 text-xs font-black">-₹{couponDiscount}</Text>
                </View>
              )}

              {isPlatformFeeEnabled && platformFee > 0 && (
                <View className="flex-row justify-between mb-2.5">
                  <Text className="text-slate-600 text-xs font-medium">{platformFeeLabel}</Text>
                  <Text className="text-[#1E1535] text-xs font-bold">₹{platformFee}</Text>
                </View>
              )}

              {isTaxEnabled && taxes > 0 && (
                <View className="flex-row justify-between mb-2.5">
                  <Text className="text-slate-600 text-xs font-medium">{taxLabel}</Text>
                  <Text className="text-[#1E1535] text-xs font-bold">₹{taxes}</Text>
                </View>
              )}

              <View className="h-[1px] bg-slate-100 my-2.5" />

              <Text className="mb-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Materials and spare parts cost extra. Agree on the price with your partner before use. Pay the partner directly for approved materials.</Text>
              <View className="flex-row justify-between items-center">
                <Text className="text-[#1E1535] text-sm font-black">{t('bookings.grandTotal')}</Text>
                <Text className="text-[#3C01A7] text-base font-black">₹{grandTotal}</Text>
              </View>
            </View>
          </ScrollView>

          {/* Sticky Bottom Checkout Bar (matches 2nd screenshot) */}
          <View className="px-4 py-3 bg-white border-t border-slate-100 shadow-lg">
            <TouchableOpacity
              onPress={handleProceedToCheckout}
              activeOpacity={0.88}
              className="w-full py-3.5 rounded-xl bg-[#6D28D9] items-center justify-center"
            >
              <Text className="text-white text-sm font-extrabold">
                {t('bookings.proceedToCheckout')} • ₹{grandTotal}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* All Coupons & Offers Modal */}
      <Modal
        visible={couponsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCouponsModalVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/55">
          <View className="bg-white rounded-t-[28px] max-h-[82%] p-5">
            <View className="flex-row items-center justify-between pb-3.5 border-b border-border-primary">
              <Text className="text-[#1E1535] text-base font-black">Coupons & Offers</Text>
              <TouchableOpacity
                onPress={() => setCouponsModalVisible(false)}
                className="w-8 h-8 rounded-full bg-slate-100 items-center justify-center"
              >
                <Ionicons name="close" size={18} color="#1E1535" />
              </TouchableOpacity>
            </View>

            <View className="flex-row items-center gap-2 mt-4">
              <TextInput
                placeholder="Enter coupon code"
                value={promoCodeInput}
                onChangeText={(txt) => {
                  setPromoCodeInput(txt.toUpperCase());
                  setPromoError('');
                }}
                autoCapitalize="characters"
                className="flex-1 bg-[#F8F7FC] border border-border-primary rounded-xl px-3.5 py-2.5 text-xs font-extrabold text-[#1E1535]"
              />
              <TouchableOpacity
                onPress={() => handleApplyPromo()}
                disabled={!promoCodeInput.trim() || !!applyingCode}
                className="px-4 py-2.5 rounded-xl bg-[#3C01A7] disabled:opacity-50"
              >
                {applyingCode === promoCodeInput.trim().toUpperCase() && applyingCode ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text className="text-white text-xs font-black uppercase">Apply</Text>
                )}
              </TouchableOpacity>
            </View>
            {promoError ? (
              <Text className="text-rose-600 text-[11px] font-bold mt-1.5">{promoError}</Text>
            ) : null}

            <ScrollView className="mt-4" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              {offersLoading ? (
                <View className="py-10 items-center">
                  <ActivityIndicator size="small" color="#3C01A7" />
                  <Text className="text-text-secondary text-xs mt-2">Loading offers...</Text>
                </View>
              ) : offers.length === 0 ? (
                <View className="py-10 items-center">
                  <Ionicons name="pricetag-outline" size={36} color="#9CA3AF" />
                  <Text className="text-[#1E1535] text-sm font-bold mt-2">No active coupons right now</Text>
                  <Text className="text-text-secondary text-xs text-center mt-1">
                    Check back soon for new discounts and rewards!
                  </Text>
                </View>
              ) : (
                offers.map((offer) => {
                  const isApplied = appliedPromo?.code === offer.code;
                  return (
                    <View
                      key={offer.id}
                      className={`p-3.5 rounded-2xl border mb-3 ${
                        isApplied
                          ? 'bg-emerald-50 border-emerald-300'
                          : offer.is_eligible
                            ? 'bg-white border-[#D8CEF6]'
                            : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <View className="flex-row items-center justify-between mb-1.5">
                        <View className="px-2.5 py-1 rounded-lg bg-[#F0EBFB] border border-[#D8CEF6]">
                          <Text className="text-[#3C01A7] text-xs font-black tracking-wider">{offer.code}</Text>
                        </View>
                        {isApplied ? (
                          <Text className="text-emerald-700 text-xs font-black uppercase">Applied ✓</Text>
                        ) : (
                          <TouchableOpacity
                            onPress={() => handleApplyPromo(offer.code)}
                            disabled={!offer.is_eligible || applyingCode === offer.code}
                            className={`px-3.5 py-1.5 rounded-lg ${
                              offer.is_eligible ? 'bg-[#3C01A7]' : 'bg-slate-200'
                            }`}
                          >
                            {applyingCode === offer.code ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <Text
                                className={`text-[11px] font-black uppercase ${
                                  offer.is_eligible ? 'text-white' : 'text-slate-500'
                                }`}
                              >
                                Apply
                              </Text>
                            )}
                          </TouchableOpacity>
                        )}
                      </View>

                      <Text className="text-[#1E1535] text-xs font-bold">
                        {offer.discount_type === 'FLAT'
                          ? `Flat ₹${offer.discount_value} OFF`
                          : `${offer.discount_value}% OFF${offer.max_discount_amount ? ` up to ₹${offer.max_discount_amount}` : ''}`}
                      </Text>
                      {offer.description ? (
                        <Text className="text-text-secondary text-[11px] mt-0.5">{offer.description}</Text>
                      ) : null}
                      <Text className={`text-[10px] font-semibold mt-1.5 ${offer.is_eligible ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {offer.is_eligible
                          ? `Save ₹${offer.estimated_discount} on this order`
                          : `Add ₹${offer.amount_needed} more (Min order ₹${offer.min_order_amount})`}
                      </Text>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
