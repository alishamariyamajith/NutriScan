import React, { useEffect, useState, useRef } from 'react';
import { View, Text, Button, StyleSheet, Alert, PermissionsAndroid, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';

// --- Color Palette ---
const COLOR_PRIMARY_GREEN = '#4CAF50'; // A vibrant green
const COLOR_DARK_GREEN = '#1B5E20';   // Darker green for headings
const COLOR_LIGHT_GREEN = '#E8F5E9';  // Very light green for subtle backgrounds/accents
const COLOR_WHITE = '#FFFFFF';
const COLOR_OFF_WHITE = '#F8F8F8';    // Main background, slightly off-white
const COLOR_BLACK = '#000000';        // Main text
const COLOR_DARK_GREY = '#333333';    // Secondary text
const COLOR_MEDIUM_GREY = '#666666';  // Hint text, disabled elements

let Camera = null;
let CameraConstants = null;
try {
  const CameraModule = require('expo-camera');
  Camera = CameraModule.Camera;
  CameraConstants = CameraModule.Constants;
  console.log('✅ expo-camera imported successfully');
} catch (error) {
  console.error('❌ expo-camera import failed:', error.message);
}

// Import your custom module (adjust path if needed)
import MyModule from '../modules/my-module'; // Assuming relative path for demonstration


export default function BarcodeScannerScreen() {
  const [scannedBarcode, setScannedBarcode] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [initStatus, setInitStatus] = useState('idle'); // 'idle' | 'installing' | 'ready'
  const [hasCameraPerm, setHasCameraPerm] = useState(false);
  const [scanTimeoutId, setScanTimeoutId] = useState(null);
  const [nutritionData, setNutritionData] = useState(null);
  const [isLoadingNutrition, setIsLoadingNutrition] = useState(false);
  const cameraRef = useRef(null); // Ref for camera preview

  // Request Android camera permission
  const requestCameraPermission = async () => {
    try {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: 'Camera Permission',
          message: 'NutriSnap needs camera access to scan barcodes.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        },
      );
      console.log('Android camera perm granted:', granted === PermissionsAndroid.RESULTS.GRANTED);
      setHasCameraPerm(granted === PermissionsAndroid.RESULTS.GRANTED);
      if (!granted) {
        Alert.alert(
          'Permission Denied',
          'Camera access required for scanning. Enable in Settings > Apps > NutriSnap > Permissions > Camera.'
        );
      }
    } catch (err) {
      console.error('Perm request failed:', err);
      setHasCameraPerm(false);
      Alert.alert('Permission Error', 'Failed to request camera access. Check settings.');
    }
  };

  // Initial request on mount
  useEffect(() => {
    requestCameraPermission();
  }, []);

  // Set up the event listener
  useEffect(() => {
    console.log('Setting up MyModule listener...');
    
    const barcodeListener = MyModule.addListener('onChange', (event) => {
      try {
        console.log('✅ Barcode scanned event (JS):', event.value, event);
        const barcode = event.value;
        setScannedBarcode(barcode);
        setIsScanning(false);
        setInitStatus('ready'); // Assuming scanner is ready after a successful scan
        if (scanTimeoutId) clearTimeout(scanTimeoutId);
        fetchNutritionData(barcode);
        Alert.alert('Scan Complete!', `Barcode: ${barcode}\nFetching nutrition...`);
      } catch (error) {
        console.error('Listener error:', error);
        Alert.alert('Scan Error', 'Failed to process scan result.');
      }
    });

    return () => {
      console.log("🧹 Removing MyModule listener.");
      barcodeListener.remove();
      if (scanTimeoutId) clearTimeout(scanTimeoutId);
    };
  }, [scanTimeoutId]);

  // Fetch nutrition data from Open Food Facts, fallback to USDA
  const fetchNutritionData = async (barcode) => {
    if (!barcode) return;
    setIsLoadingNutrition(true);
    setNutritionData(null);

    let product = null;
    let source = '';

    // --- helpers ---
    const safeValue = (v) => (v === undefined || v === null ? 'N/A' : v);

    // OpenFoodFacts nutriment lookup: try several typical key variants
    const getOffNutrient = (nutriments = {}, candidates = []) => {
      for (const c of candidates) {
        if (nutriments[c] !== undefined && nutriments[c] !== null) return nutriments[c];
        // common variants
        const vars = [`${c}_100g`, `${c}_serving`, `${c}_value`, c.replace('-', '_')];
        for (const v of vars) {
          if (nutriments[v] !== undefined && nutriments[v] !== null) return nutriments[v];
        }
      }
      return 'N/A';
    };

    // USDA nutrients: find by regex in nutrientName (case-insensitive)
    const findUsdaNutrient = (foodNutrients = [], regex) => {
      if (!Array.isArray(foodNutrients)) return 'N/A';
      const lowerRegex = (s) => new RegExp(s, 'i');
      const item = foodNutrients.find(n => {
        const name = (n.nutrientName || n.name || '').toString();
        return regex.test(name);
      });
      if (!item) return 'N/A';
      return (item.value ?? item.amount ?? item.nutrientValue ?? 'N/A');
    };

    try {
      // -------- Try Open Food Facts (fast)
      console.log(`🌱 Fetching OFF for barcode: ${barcode}`);
      const offController = new AbortController();
      const offTimeoutId = setTimeout(() => offController.abort(), 20000); // Increased timeout to 20 seconds
      try {
        const offResponse = await fetch(`https://world.openfoodfacts.org/api/v0/product/${barcode}.json`, {
          signal: offController.signal,
        });
        clearTimeout(offTimeoutId);

        if (offResponse.ok) {
          const offData = await offResponse.json();
          if (offData?.status === 1 && offData.product) {
            const p = offData.product;
            product = {
              product_name: p.product_name || p.product_name_en || p.brands || 'Unknown product',
              ingredients_text: p.ingredients_text || p.ingredients_text_en || 'No ingredients listed',
              serving_size: p.serving_size || p.serving_size_value || 'N/A',
              nutriments: {
                energy_kcal: getOffNutrient(p.nutriments, ['energy-kcal', 'energy', 'energy_kcal']),
                fat: getOffNutrient(p.nutriments, ['fat', 'fat_100g', 'saturated-fat']),
                proteins: getOffNutrient(p.nutriments, ['proteins', 'protein']),
                carbohydrates: getOffNutrient(p.nutriments, ['carbohydrates', 'carbohydrate', 'carbohydrate_by_difference']),
                sugars: getOffNutrient(p.nutriments, ['sugars', 'sugars_100g', 'sugar']),
              },
            };
            source = 'Open Food Facts';
          } else {
            console.log('OFF: product not found or incomplete');
          }
        } else {
          console.warn('OFF response not ok', offResponse.status);
        }
      } catch (offErr) {
        clearTimeout(offTimeoutId);
        if (offErr.name !== 'AbortError') console.error('❌ OpenFoodFacts fetch failed:', offErr);
        else console.warn('OFF fetch aborted (timeout)');
      }

      // -------- Fallback to USDA if OFF didn't return a product
      if (!product) {
        console.log(`🌱 Falling back to USDA for barcode: ${barcode}`);
        const usdaApiKey = 'YOUR_USDA_API_KEY'; // <<< IMPORTANT: REPLACE WITH YOUR REAL USDA API KEY
        if (usdaApiKey === 'YOUR_USDA_API_KEY') {
            console.warn('⚠️ USDA API key is a demo key. Register for a real key to avoid 429 errors.');
            Alert.alert('USDA API Warning', 'Please replace "YOUR_USDA_API_KEY" with a real USDA API key in BarcodeScannerScreen.js to fetch nutrition data reliably.');
        }

        const usdaController = new AbortController();
        const usdaTimeoutId = setTimeout(() => usdaController.abort(), 10000);
        try {
          const usdaResponse = await fetch(
            `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(barcode)}&api_key=${usdaApiKey}`,
            { signal: usdaController.signal }
          );
          clearTimeout(usdaTimeoutId);

          if (usdaResponse.ok) {
            const usdaData = await usdaResponse.json();
            if (usdaData?.foods && usdaData.foods.length > 0) {
              const f = usdaData.foods[0];
              product = {
                product_name: f.description || f.brandOwner || 'Unknown product',
                ingredients_text: f.ingredients || 'No ingredients listed',
                serving_size: f.servingSize ? `${f.servingSize} ${f.servingSizeUnit || ''}` : 'N/A',
                nutriments: {
                  energy_kcal: findUsdaNutrient(f.foodNutrients, /energy|calorie/),
                  fat: findUsdaNutrient(f.foodNutrients, /total lipid|fat/),
                  proteins: findUsdaNutrient(f.foodNutrients, /protein/),
                  carbohydrates: findUsdaNutrient(f.foodNutrients, /carbohydrate/),
                  sugars: findUsdaNutrient(f.foodNutrients, /sugar/),
                },
              };
              source = 'USDA';
            } else {
              console.log('USDA: no foods matched');
            }
          } else {
            console.warn('USDA response not ok', usdaResponse.status);
            if (usdaResponse.status === 429) {
                Alert.alert('Rate Limit Exceeded', 'You\'ve made too many requests to the USDA API. Please register for a real API key or wait.');
            }
          }
        } catch (usdaErr) {
          clearTimeout(usdaTimeoutId);
          if (usdaErr.name !== 'AbortError') console.error('❌ USDA fetch failed:', usdaErr);
          else console.warn('USDA fetch aborted (timeout)');
        }
      }

      // -------- Build final state
      if (product) {
        console.log(`🍎 Nutrition data fetched from ${source}:`, product);
        setNutritionData({
          name: product.product_name || 'Unknown Product',
          ingredients: product.ingredients_text || 'No ingredients listed',
          servingSize: product.serving_size || 'N/A',
          nutrients: {
            calories: safeValue(product.nutriments?.energy_kcal),
            fat: safeValue(product.nutriments?.fat),
            proteins: safeValue(product.nutriments?.proteins),
            carbs: safeValue(product.nutriments?.carbohydrates),
            sugar: safeValue(product.nutriments?.sugars),
          },
          source,
        });
      } else {
        setNutritionData({ error: `No data found for ${barcode}` });
        Alert.alert('Lookup Failed', `No nutrition info found in Open Food Facts or USDA for barcode ${barcode}.`);
      }
    } finally {
      setIsLoadingNutrition(false);
    }
  };


  // Cancel scan manually
  const cancelScan = () => {
    console.log('🛑 Canceling scan...');
    setIsScanning(false);
    setInitStatus('idle');
    if (scanTimeoutId) {
      clearTimeout(scanTimeoutId);
      setScanTimeoutId(null);
    }
    Alert.alert('Scan Canceled', 'Ready for next try.');
  };

  // Retry scan after results
  const retryScan = () => {
    setScannedBarcode(null);
    setNutritionData(null);
    initiateBarcodeScan();
  };

  async function initiateBarcodeScan() {
    if (isScanning) {
      console.log("Scan already in progress.");
      return;
    }
    if (!hasCameraPerm) {
      Alert.alert('Permission Required', 'Grant camera access first.');
      return;
    }

    setIsScanning(true);
    setScannedBarcode(null);
    setInitStatus('installing'); // Indicates that native modules might be installing

    try {
      console.log("🚀 Attempting to call scanBarcode (JS side)...");
      const result = await MyModule.scanBarcode();
      console.log('📡 Scan initiated/completed result (JS):', result);
      
      if (result === 'INSTALLATION_INITIATED') { // Changed from INSTALLATION_STARTED
        console.log('⏳ Module installing—starting background scan. Point camera at barcode!');
        // Timeout after 30s if no event
        const timeoutId = setTimeout(() => {
          if (isScanning) {
            console.log('⏰ Scan timeout—aborting.');
            setIsScanning(false);
            setInitStatus('idle');
            Alert.alert('Scan Timeout', 'No barcode detected. Try again in good light.');
          }
        }, 30000);
        setScanTimeoutId(timeoutId);
      } else if (result === 'SCAN_COMPLETED') {
        console.log('Scan done immediately—check listener for value.');
        // If scan completed immediately, the listener would have fired already
      } else {
        console.log('Unexpected result:', result);
      }

    } catch (error) {
      console.error('❌ Barcode scan failed (JS side):', error.code, error.message);
      setIsScanning(false);
      setInitStatus('idle');
      Alert.alert(
        'Scan Error',
        `Code: ${error.code || 'UNKNOWN'}\nMessage: ${error.message || 'An unknown error occurred.'}`
      );
    }
  }

  // Dynamic style for status color
  const statusMessage = initStatus === 'installing' ? 'Installing modules & scanning...' :
                        initStatus === 'ready' ? 'Ready to scan' :
                        'Idle';

  const statusTextStyle = {
    ...styles.statusText,
    color: isScanning ? COLOR_PRIMARY_GREEN : (hasCameraPerm ? COLOR_PRIMARY_GREEN : 'red'), // Red for no perm
  };
  
  // Safe Camera Preview (fallback if not available)
  const renderCameraPreview = () => { // MOVED THIS FUNCTION DEFINITION OUTSIDE THE RETURN BLOCK
    if (!Camera || !CameraConstants) {
      return (
        <View style={styles.cameraFallback}>
          <Text style={styles.fallbackText}>Camera Preview Unavailable</Text>
          <Text style={styles.fallbackSubtext}>Background scan active—point device at barcode</Text>
        </View>
      );
    }

    return (
      <View style={styles.cameraContainer}>
        <Camera
          ref={cameraRef}
          style={styles.camera}
          type={CameraConstants.Type.back}
          onBarCodeScanned={null} // Use MyModule for detection
        />
        <Text style={styles.aimText}>Aim at barcode</Text>
      </View>
    );
  };


  return (
    <View style={styles.container}>
  <ScrollView contentContainerStyle={styles.scrollContent}>
    <Text style={styles.title}>NutriSnap Barcode Scanner</Text>

    {/* Step 1: Only show Start button before scanning */}
    {!isScanning && !scannedBarcode && (
      <View style={styles.centerWrapper}>
        
      </View>
        )}
        
        <View style={styles.buttonWrapper}>
          <Button
            title={isScanning ? "Scanning..." : "Start Barcode Scan"}
            onPress={initiateBarcodeScan}
            disabled={isScanning || !hasCameraPerm}
            color={isScanning ? COLOR_PRIMARY_GREEN : COLOR_PRIMARY_GREEN} // Green when active, grey when scanning
          />
        </View>
        
        {/* Cancel button during scan */}
        {isScanning && (
          <View style={styles.buttonWrapper}>
            <Button
              title="Cancel Scan"
              onPress={cancelScan}
              color={COLOR_DARK_GREY} // Black/dark grey for cancel
            />
          </View>
        )}
        
        {/* Safe Camera Preview During Scan */}
        {isScanning && renderCameraPreview()}
        
        {/* Nutrition Results */}
        {scannedBarcode && !isScanning && (
          <View style={styles.card}>
            <Text style={styles.scannedBarcode}>Scanned Barcode: {scannedBarcode}</Text>
            {isLoadingNutrition ? (
              <ActivityIndicator size="large" color={COLOR_PRIMARY_GREEN} style={{ marginTop: 20 }} />
            ) : nutritionData ? (
              nutritionData.error ? (
                <Text style={styles.error}>{nutritionData.error}</Text>
              ) : (
                <>
                  <Text style={styles.productName}>{nutritionData.name}</Text>
                  <Text style={styles.productSource}>Source: {nutritionData.source}</Text>
                  <Text style={styles.section}>Serving Size: {nutritionData.servingSize}</Text>
                  <Text style={styles.section}>Ingredients:</Text>
                  <Text style={styles.ingredients}>{nutritionData.ingredients}</Text>
                  <Text style={styles.section}>Nutrition (per serving):</Text>
                  <View style={styles.nutrients}>
                    <Text style={styles.nutrientText}>Calories: {nutritionData.nutrients.calories} kcal</Text>
                    <Text style={styles.nutrientText}>Fat: {nutritionData.nutrients.fat}g</Text>
                    <Text style={styles.nutrientText}>Proteins: {nutritionData.nutrients.proteins}g</Text>
                    <Text style={styles.nutrientText}>Carbohydrates: {nutritionData.nutrients.carbs}g</Text>
                    <Text style={styles.nutrientText}>Sugar: {nutritionData.nutrients.sugar}g</Text>
                  </View>
                  <View style={styles.buttonWrapper}>
                    <Button title="Add to Log" onPress={() => { /* TODO: Implement add to log functionality */ }} color={COLOR_PRIMARY_GREEN} />
                  </View>
                </>
              )
            ) : (
              <Text style={styles.loading}>Loading nutrition...</Text>
            )}
            <View style={styles.buttonWrapper}>
              <Button title="Scan Another" onPress={retryScan} color={COLOR_DARK_GREY} />
            </View>
          </View>
        )}
        
        {isScanning && !scannedBarcode && (
          <Text style={styles.scanningPrompt}>
            Scanning in progress... (Status: {statusMessage})
            {'\n'}💡 Point device at food barcode
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLOR_OFF_WHITE,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center', 
  },
  centerWrapper: {
  justifyContent: 'center',
  alignItems: 'center',
  height: 200, 
  width: '80%',
},
  title: {
    fontSize: 28,
    fontWeight: '800', // Make it bolder
    color: COLOR_DARK_GREEN,
    marginTop: 30, // More top margin
    marginBottom: 15,
    textAlign: 'center',
  },
  statusText: {
    fontSize: 15,
    marginBottom: 15, // More bottom margin
    textAlign: 'center',
    color: COLOR_DARK_GREY, // Default status text color
  },
  buttonWrapper: {
    width: '80%',
    marginVertical: 8, // Add vertical spacing between buttons
    borderRadius: 8, // Slightly rounded buttons
    overflow: 'hidden', // Ensures button background respects borderRadius
    shadowColor: COLOR_BLACK, // Add subtle shadow for depth
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3, // Android shadow
  },
  cameraContainer: {
    width: '100%',
    height: 300, // Increased height
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: COLOR_LIGHT_GREEN,
    marginVertical: 20, // More spacing
    borderWidth: 2, // Subtle border
    borderColor: COLOR_PRIMARY_GREEN,
  },
  camera: { flex: 1 },
  cameraFallback: {
    width: '100%',
    height: 300,
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: COLOR_DARK_GREY,
    marginVertical: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fallbackText: {
    color: COLOR_WHITE,
    fontSize: 18,
    fontWeight: 'bold',
  },
  fallbackSubtext: {
    color: COLOR_WHITE,
    fontSize: 14,
    marginTop: 5,
    textAlign: 'center',
  },
  aimText: {
    position: 'absolute',
    bottom: 10,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: COLOR_WHITE,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.6)', // Darker overlay for better text contrast
    paddingVertical: 8,
    borderRadius: 8,
    marginHorizontal: '15%', // Center and give some horizontal padding
  },
  card: {
    width: '100%',
    backgroundColor: COLOR_WHITE,
    borderRadius: 16,
    padding: 25, // More padding
    marginTop: 25, // More top margin
    shadowColor: COLOR_BLACK,
    shadowOpacity: 0.15, // Slightly stronger shadow
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 5,
  },
  scannedBarcode: {
    textAlign: 'center',
    fontWeight: '700',
    color: COLOR_PRIMARY_GREEN,
    fontSize: 16,
    marginBottom: 15,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLOR_LIGHT_GREEN,
  },
  productName: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    color: COLOR_DARK_GREEN,
    marginBottom: 6,
  },
  productSource: {
    fontSize: 13,
    textAlign: 'center',
    color: COLOR_MEDIUM_GREY,
    marginBottom: 15,
  },
  section: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 15,
    marginBottom: 5,
    color: COLOR_DARK_GREY,
  },
  ingredients: {
    fontSize: 14,
    color: COLOR_DARK_GREY,
    lineHeight: 22,
  },
  nutrients: {
    backgroundColor: COLOR_LIGHT_GREEN,
    padding: 15,
    borderRadius: 12,
    marginTop: 15,
    marginBottom: 20,
  },
  nutrientText: {
    fontSize: 15,
    color: COLOR_DARK_GREY,
    marginVertical: 2,
  },
  error: {
    textAlign: 'center',
    color: COLOR_BLACK, // Changed from red to black for error within theme
    fontWeight: '700',
    marginTop: 20,
    fontSize: 16,
  },
  loading: {
    textAlign: 'center',
    color: COLOR_MEDIUM_GREY,
    marginTop: 20,
    fontSize: 15,
  },
  scanningPrompt: {
    textAlign: 'center',
    color: COLOR_PRIMARY_GREEN,
    marginTop: 20,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
  },
});