import { Ionicons } from "@expo/vector-icons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AppProvider } from "./src/context/AppContext";
import { GarageAuthProvider, useGarageAuth } from "./src/context/GarageAuthContext";
import { BookingDetailScreen } from "./src/screens/BookingDetailScreen";
import { BookingsScreen } from "./src/screens/BookingsScreen";
import { ForcePasswordChangeScreen } from "./src/screens/ForcePasswordChangeScreen";
import { GarageLoginScreen } from "./src/screens/GarageLoginScreen";
import { MyAccountScreen } from "./src/screens/MyAccountScreen";
import { MyGarageScreen } from "./src/screens/MyGarageScreen";
import { RegisterGarageScreen } from "./src/screens/RegisterGarageScreen";
import { RequestsScreen } from "./src/screens/RequestsScreen";
import { TeamScreen } from "./src/screens/TeamScreen";
import { COLORS } from "./src/theme/colors";
import type { GarageBooking } from "./src/types/api";

type BookingsStackParams = {
  BookingsList: undefined;
  BookingDetail: { bookingId: string; initialBooking?: GarageBooking };
};

const Tab = createBottomTabNavigator();
const BookingsStack = createNativeStackNavigator<BookingsStackParams>();

function BookingsNavigator() {
  return (
    <BookingsStack.Navigator screenOptions={{ headerShown: false }}>
      <BookingsStack.Screen name="BookingsList">
        {({ navigation }) => (
          <BookingsScreen
            onSelectBooking={(booking) =>
              navigation.navigate("BookingDetail", { bookingId: booking.id, initialBooking: booking })
            }
          />
        )}
      </BookingsStack.Screen>
      <BookingsStack.Screen name="BookingDetail">
        {({ route, navigation }) => (
          <BookingDetailScreen
            bookingId={route.params.bookingId}
            initialBooking={route.params.initialBooking}
            onBack={() => navigation.goBack()}
          />
        )}
      </BookingsStack.Screen>
    </BookingsStack.Navigator>
  );
}

const TAB_BAR_STYLE = {
  backgroundColor: COLORS.navy,
  borderTopColor: "rgba(28, 244, 240, 0.16)",
  height: 62,
  paddingBottom: 8,
  paddingTop: 6,
};

function RootNavigator() {
  const { status, managesGarage, user } = useGarageAuth();

  if (status === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.navy, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={COLORS.teal} size="large" />
      </View>
    );
  }

  if (status === "ready" && user?.mustChangePassword) {
    return <ForcePasswordChangeScreen />;
  }

  if (status === "signedOut") {
    return (
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: COLORS.teal,
          tabBarInactiveTintColor: COLORS.slate,
          tabBarStyle: TAB_BAR_STYLE,
          tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
          tabBarIcon: ({ color, size, focused }) => {
            const name: keyof typeof Ionicons.glyphMap =
              route.name === "SignIn"
                ? focused ? "log-in" : "log-in-outline"
                : focused ? "add-circle" : "add-circle-outline";
            return <Ionicons name={name} size={size} color={color} />;
          },
        })}
      >
        <Tab.Screen name="SignIn" options={{ tabBarLabel: "Sign In" }}>
          {({ navigation }) => <GarageLoginScreen onOpenRegister={() => navigation.navigate("Register")} />}
        </Tab.Screen>
        <Tab.Screen name="Register" component={RegisterGarageScreen} options={{ tabBarLabel: "Register as Partner" }} />
      </Tab.Navigator>
    );
  }

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: COLORS.teal,
        tabBarInactiveTintColor: COLORS.slate,
        tabBarStyle: TAB_BAR_STYLE,
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: "700" },
        tabBarIcon: ({ color, size, focused }) => {
          let name: keyof typeof Ionicons.glyphMap = "construct-outline";
          if (route.name === "Garage") name = focused ? "construct" : "construct-outline";
          if (route.name === "Bookings") name = focused ? "calendar" : "calendar-outline";
          if (route.name === "Requests") name = focused ? "document-text" : "document-text-outline";
          if (route.name === "MyAccount") name = focused ? "person-circle" : "person-circle-outline";
          if (route.name === "Team") name = focused ? "people" : "people-outline";
          return <Ionicons name={name} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Garage" component={MyGarageScreen} options={{ tabBarLabel: "My Garage" }} />
      <Tab.Screen name="Bookings" component={BookingsNavigator} options={{ tabBarLabel: "Bookings" }} />
      {managesGarage ? (
        <Tab.Screen name="Requests" component={RequestsScreen} options={{ tabBarLabel: "Requests" }} />
      ) : null}
      {managesGarage ? (
        <Tab.Screen name="Team" component={TeamScreen} options={{ tabBarLabel: "Team" }} />
      ) : null}
      <Tab.Screen name="MyAccount" component={MyAccountScreen} options={{ tabBarLabel: "My Account" }} />
    </Tab.Navigator>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <GarageAuthProvider>
          <NavigationContainer>
            <StatusBar style="light" backgroundColor={COLORS.navy} />
            <RootNavigator />
          </NavigationContainer>
        </GarageAuthProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
