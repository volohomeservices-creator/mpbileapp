import { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  BackHandler,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getAddresses, addAddress, updateAddress, deleteAddress, setDefaultAddress } from '@/api/profile';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { EmptyState } from '@/components/ui/EmptyState';
import MapPinModal from '@/components/maps/MapPinModal';

export default function SavedAddressesScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('HOME');
  const [newAddressText, setNewAddressText] = useState('');
  const [newCoords, setNewCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapPinVisible, setMapPinVisible] = useState(false);

  const resetForm = () => {
    setIsAdding(false);
    setEditingId(null);
    setNewLabel('HOME');
    setNewAddressText('');
    setNewCoords(null);
  };

  const openEdit = (item: any) => {
    setEditingId(item.id);
    setNewLabel(String(item.label || 'HOME').toUpperCase());
    setNewAddressText(item.address || item.formatted_address || '');
    setNewCoords(
      item.latitude != null && item.longitude != null
        ? { lat: Number(item.latitude), lng: Number(item.longitude) }
        : null
    );
    setIsAdding(true);
  };

  const notify = (title: string, msg: string) => {
    if (Platform.OS === 'web') {
      alert(`${title}: ${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const handleBack = () => {
    if (isAdding) {
      resetForm();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(customer)/profile');
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      handleBack();
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [isAdding]);

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['addresses'],
    queryFn: getAddresses,
  });

  useRefreshOnFocus(refetch);

  const addresses: any[] = data?.addresses ?? [];

  const addMutation = useMutation({
    mutationFn: addAddress,
    onSuccess: (res) => {
      if (res.success) {
        notify('Saved', 'Address saved successfully.');
        queryClient.invalidateQueries({ queryKey: ['addresses'] });
        setNewAddressText('');
        setNewCoords(null);
        setNewLabel('HOME');
        setIsAdding(false);
      }
    },
    onError: (err: any) => {
      notify('Error', err?.response?.data?.error ?? 'Failed to save address.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAddress,
    onSuccess: (res) => {
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ['addresses'] });
      }
    },
    onError: (err: any) => {
      notify('Error', err?.response?.data?.error ?? 'Failed to delete address.');
    },
  });

  const setDefaultMutation = useMutation({
    mutationFn: setDefaultAddress,
    onSuccess: (res) => {
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ['addresses'] });
      }
    },
    onError: (err: any) => {
      notify('Error', err?.response?.data?.error ?? 'Failed to set default address.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => updateAddress(id, payload),
    onSuccess: (res) => {
      if (res.success) {
        notify('Updated', 'Address updated successfully.');
        queryClient.invalidateQueries({ queryKey: ['addresses'] });
        resetForm();
      }
    },
    onError: (err: any) => {
      notify('Error', err?.response?.data?.error ?? 'Failed to update address.');
    },
  });

  const handleAddSubmit = () => {
    if (!newAddressText.trim()) {
      notify('Validation', 'Please enter a full address or pick one on the map.');
      return;
    }
    if (editingId) {
      updateMutation.mutate({
        id: editingId,
        payload: {
          label: newLabel,
          address: newAddressText.trim(),
          formatted_address: newAddressText.trim(),
          latitude: newCoords?.lat,
          longitude: newCoords?.lng,
        },
      });
      return;
    }
    addMutation.mutate({
      label: newLabel,
      address: newAddressText.trim(),
      is_default: addresses.length === 0,
      latitude: newCoords?.lat,
      longitude: newCoords?.lng,
    });
  };

  const handleDeletePress = (id: string) => {
    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to delete this saved location?')) {
        deleteMutation.mutate(id);
      }
    } else {
      Alert.alert('Delete Address', 'Are you sure you want to delete this saved location?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteMutation.mutate(id) },
      ]);
    }
  };

  const getLabelIcon = (label: string) => {
    switch (String(label || '').toUpperCase()) {
      case 'HOME':
        return 'home';
      case 'WORK':
        return 'briefcase';
      default:
        return 'location';
    }
  };

  const getLabelTheme = (label: string) => {
    switch (String(label || '').toUpperCase()) {
      case 'HOME':
        return { bg: '#F0EBFB', border: '#D8CEF6', icon: '#3C01A7', text: '#3C01A7' };
      case 'WORK':
        return { bg: '#ECFDF5', border: '#A7F3D0', icon: '#059669', text: '#047857' };
      default:
        return { bg: '#FEF3C7', border: '#FDE68A', icon: '#D97706', text: '#B45309' };
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#F8F7FC]" edges={['top']}>
      {/* Header */}
      <View className="px-5 py-3.5 flex-row justify-between items-center border-b border-slate-100 bg-white">
        <View className="flex-row items-center flex-1">
          <TouchableOpacity
            onPress={handleBack}
            activeOpacity={0.75}
            className="w-9 h-9 rounded-xl bg-[#F4F2FA] justify-center items-center mr-3"
          >
            <Ionicons name="arrow-back" size={18} color="#1E1535" />
          </TouchableOpacity>
          <View>
            <Text className="text-[#1E1535] text-lg font-black">Saved Locations</Text>
            {!isLoading && (
              <Text className="text-slate-500 text-[11px] font-medium">
                {addresses.length === 0
                  ? 'No addresses saved yet'
                  : `${addresses.length} saved ${addresses.length === 1 ? 'address' : 'addresses'}`}
              </Text>
            )}
          </View>
        </View>

        {!isAdding && (
          <TouchableOpacity
            onPress={() => setIsAdding(true)}
            activeOpacity={0.85}
            className="px-3.5 py-2 rounded-xl bg-[#3C01A7] flex-row items-center gap-1"
          >
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text className="text-white text-xs font-extrabold">Add</Text>
          </TouchableOpacity>
        )}
      </View>

      {isLoading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#3C01A7" />
          <Text className="text-slate-500 text-xs mt-2.5 font-medium">Loading saved locations…</Text>
        </View>
      ) : isError ? (
        <View className="flex-1 justify-center items-center px-8">
          <Ionicons name="alert-circle-outline" size={44} color="#DC2626" />
          <Text className="text-[#1E1535] text-base font-black mt-3">Couldn’t load locations</Text>
          <Text className="text-slate-500 text-xs text-center mt-1 mb-5">
            Please check your connection and try again.
          </Text>
          <TouchableOpacity
            onPress={() => refetch()}
            className="px-6 py-2.5 rounded-xl bg-[#3C01A7]"
          >
            <Text className="text-white text-xs font-black uppercase">Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 20, paddingBottom: 110 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Add New Location Form */}
          {isAdding && (
            <View className="bg-white border border-[#D8CEF6] rounded-3xl p-5 mb-5 shadow-sm">
              <View className="flex-row items-center justify-between mb-4">
                <Text className="text-[#1E1535] text-sm font-black">
                  {editingId ? 'Edit Address' : 'Add New Address'}
                </Text>
                <TouchableOpacity
                  onPress={resetForm}
                  className="w-7 h-7 rounded-full bg-slate-100 items-center justify-center"
                >
                  <Ionicons name="close" size={16} color="#584F75" />
                </TouchableOpacity>
              </View>

              {/* Label Chips */}
              <Text className="text-[10px] font-black text-slate-500 uppercase tracking-wider mb-2">
                Save As
              </Text>
              <View className="flex-row gap-2 mb-4">
                {['HOME', 'WORK', 'OTHER'].map((lbl) => {
                  const selected = newLabel === lbl;
                  return (
                    <TouchableOpacity
                      key={lbl}
                      onPress={() => setNewLabel(lbl)}
                      activeOpacity={0.8}
                      className={`flex-1 py-2.5 rounded-xl border flex-row items-center justify-center gap-1.5 ${
                        selected
                          ? 'bg-[#F0EBFB] border-[#3C01A7]'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <Ionicons
                        name={getLabelIcon(lbl) as any}
                        size={14}
                        color={selected ? '#3C01A7' : '#64748B'}
                      />
                      <Text
                        className={`text-xs font-extrabold ${
                          selected ? 'text-[#3C01A7]' : 'text-slate-600'
                        }`}
                      >
                        {lbl}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Google Map Pin Button */}
              <TouchableOpacity
                onPress={() => setMapPinVisible(true)}
                activeOpacity={0.85}
                className="mb-3 py-3 px-4 bg-[#3C01A7] rounded-xl flex-row items-center justify-center gap-2"
              >
                <Ionicons name="map-outline" size={16} color="#FFFFFF" />
                <Text className="text-white text-xs font-black">Pinpoint on Google Map</Text>
              </TouchableOpacity>

              {newCoords && (
                <View className="mb-3 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 flex-row items-center justify-between">
                  <View className="flex-row items-center gap-1.5">
                    <Ionicons name="checkmark-circle" size={15} color="#059669" />
                    <Text className="text-emerald-800 text-[11px] font-bold">
                      Pinned: {newCoords.lat.toFixed(4)}, {newCoords.lng.toFixed(4)}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setMapPinVisible(true)}>
                    <Text className="text-[#3C01A7] text-[10px] font-black uppercase">Change</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Full Address Input */}
              <Text className="text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                Complete Address
              </Text>
              <TextInput
                value={newAddressText}
                onChangeText={setNewAddressText}
                placeholder="Flat / House No., Building, Landmark, Area, Pincode"
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={3}
                className="w-full bg-[#F8F7FC] border border-slate-200 rounded-xl p-3.5 text-[#1E1535] text-sm font-medium min-h-[86px] mb-4"
                style={{ textAlignVertical: 'top' }}
              />

              {/* Action Buttons */}
              <View className="flex-row gap-3">
                <TouchableOpacity
                  onPress={resetForm}
                  className="flex-1 py-3 border border-slate-200 rounded-xl items-center justify-center bg-white"
                >
                  <Text className="text-slate-600 font-extrabold text-xs">Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleAddSubmit}
                  disabled={addMutation.isPending || updateMutation.isPending}
                  className="flex-1 py-3 bg-[#3C01A7] rounded-xl items-center justify-center"
                >
                  {addMutation.isPending || updateMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text className="text-white font-extrabold text-xs">
                      {editingId ? 'Update Address' : 'Save Address'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Quick Add CTA Card */}
          {!isAdding && (
            <TouchableOpacity
              onPress={() => setIsAdding(true)}
              activeOpacity={0.8}
              className="mb-4 py-3.5 px-4 rounded-2xl border border-dashed border-[#A78BFA] bg-[#F5F2FF] flex-row items-center justify-center gap-2"
            >
              <Ionicons name="add-circle-outline" size={19} color="#3C01A7" />
              <Text className="text-[#3C01A7] text-xs font-black">Add a New Address</Text>
            </TouchableOpacity>
          )}

          {/* Saved Addresses List */}
          {addresses.length === 0 && !isAdding ? (
            <View className="mt-6">
              <EmptyState
                icon="map-outline"
                title="No saved locations"
                message="Save your home, office, or regular service addresses for a faster checkout next time."
              />
            </View>
          ) : (
            addresses.map((item: any) => {
              const theme = getLabelTheme(item.label);
              const locationFallback = [item.city, item.state, item.pincode].filter(Boolean).join(', ');
              const addressText =
                (item.address && String(item.address).trim()) ||
                (item.formatted_address && String(item.formatted_address).trim()) ||
                (item.address_line && String(item.address_line).trim()) ||
                locationFallback ||
                'Tap to add full address details';
              const hasCoords = item.latitude != null && item.longitude != null;

              return (
                <View
                  key={item.id}
                  className={`bg-white rounded-2xl p-4 mb-3.5 border ${
                    item.is_default ? 'border-[#C4B5FD]' : 'border-slate-200/80'
                  } shadow-xs`}
                >
                  <TouchableOpacity
                    onPress={() => openEdit(item)}
                    activeOpacity={0.75}
                    className="flex-row items-start"
                  >
                    {/* Icon Badge */}
                    <View
                      style={{ backgroundColor: theme.bg, borderColor: theme.border }}
                      className="w-11 h-11 rounded-2xl items-center justify-center mr-3 border"
                    >
                      <Ionicons name={getLabelIcon(item.label) as any} size={20} color={theme.icon} />
                    </View>

                    {/* Content */}
                    <View className="flex-1">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text
                          style={{ color: theme.text }}
                          className="text-xs font-black uppercase tracking-wider"
                        >
                          {item.label || 'OTHER'}
                        </Text>

                        {item.is_default && (
                          <View className="bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full flex-row items-center gap-1">
                            <Ionicons name="checkmark-circle" size={11} color="#059669" />
                            <Text className="text-emerald-700 text-[9px] font-black uppercase tracking-wider">
                              Default
                            </Text>
                          </View>
                        )}
                      </View>

                      <Text className="text-[#1E1535] text-[13px] font-medium mt-1.5 leading-5">
                        {addressText}
                      </Text>

                      {hasCoords && (
                        <View className="flex-row items-center gap-1 mt-2">
                          <Ionicons name="navigate-circle-outline" size={13} color="#64748B" />
                          <Text className="text-slate-500 text-[10px] font-semibold">
                            GPS pinned • {Number(item.latitude).toFixed(4)}, {Number(item.longitude).toFixed(4)}
                          </Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>

                  {/* Bottom Action Row */}
                  <View className="flex-row items-center justify-between mt-3.5 pt-3 border-t border-slate-100">
                    <View className="flex-row items-center gap-2">
                      {!item.is_default && (
                        <TouchableOpacity
                          onPress={() => setDefaultMutation.mutate(item.id)}
                          disabled={setDefaultMutation.isPending}
                          activeOpacity={0.8}
                          className="px-3 py-1.5 rounded-lg bg-[#F0EBFB] border border-[#D8CEF6] flex-row items-center gap-1"
                        >
                          <Ionicons name="star-outline" size={13} color="#3C01A7" />
                          <Text className="text-[#3C01A7] text-[11px] font-extrabold">Set as Default</Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        onPress={() => openEdit(item)}
                        activeOpacity={0.8}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex-row items-center gap-1"
                      >
                        <Ionicons name="create-outline" size={13} color="#475569" />
                        <Text className="text-slate-700 text-[11px] font-extrabold">Edit</Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      onPress={() => handleDeletePress(item.id)}
                      disabled={deleteMutation.isPending}
                      activeOpacity={0.75}
                      className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 flex-row items-center gap-1"
                    >
                      <Ionicons name="trash-outline" size={13} color="#DC2626" />
                      <Text className="text-rose-600 text-[11px] font-extrabold">Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}

          {isFetching && !isLoading && (
            <ActivityIndicator size="small" color="#3C01A7" className="mt-2" />
          )}
        </ScrollView>
      )}

      {/* Google Map Pin Modal */}
      <MapPinModal
        visible={mapPinVisible}
        onClose={() => setMapPinVisible(false)}
        initialLat={newCoords?.lat}
        initialLng={newCoords?.lng}
        onConfirm={(loc) => {
          setNewAddressText(loc.address);
          setNewCoords({ lat: loc.lat, lng: loc.lng });
        }}
      />
    </SafeAreaView>
  );
}
