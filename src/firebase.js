import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyCzTceCv7Zcydek5S2Q6zyHXJ9L8Ky-wlI",
    authDomain: "campusmate-d1c8d.firebaseapp.com",
    databaseURL: "https://campusmate-d1c8d-default-rtdb.asia-southeast1.firebasedatabase.app/",
    projectId: "campusmate-d1c8d",
    storageBucket: "campusmate-d1c8d.firebasestorage.app",
    messagingSenderId: "419939498687",
    appId: "1:419939498687:web:1a4b45eac06c6b49e8240a",
    measurementId: "G-J7WMLS7PKK"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Firebase Authentication
export const auth = getAuth(app);

// Cloud Firestore
export const db = getFirestore(app);

export const storage = getStorage(app);
