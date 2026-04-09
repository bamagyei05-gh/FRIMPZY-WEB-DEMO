import React, { useState, useRef, useEffect, Component } from "react";
import { motion, AnimatePresence } from "motion/react";
import { GoogleGenAI, Type } from "@google/genai";
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  FacebookAuthProvider,
  OAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser,
  ConfirmationResult
} from "firebase/auth";
import { 
  doc, 
  setDoc, 
  getDoc, 
  collection, 
  addDoc, 
  query, 
  where, 
  getDocs,
  orderBy,
  limit,
  Timestamp,
  getDocFromServer
} from "firebase/firestore";
import { auth, db } from "./firebase";
import { 
  Leaf, 
  BookOpen, 
  MessageCircle, 
  Phone, 
  MapPin, 
  Instagram, 
  Twitter, 
  ChevronRight,
  ArrowRight,
  Droplets,
  Calculator,
  User,
  Target,
  Utensils,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Send,
  X,
  Menu,
  Bot,
  Minimize2,
  Maximize2,
  LogOut,
  LogIn,
  History,
  Home,
  UserPlus,
  Facebook,
  Smartphone,
  Mail,
  Lock,
  Apple,
  Download,
  Share2,
  FileText
} from "lucide-react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// Initialize Gemini AI
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorInfo: string | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorInfo: error.message };
  }

  render() {
    if (this.state.hasError) {
      let displayMessage = "Something went wrong. Please try again later.";
      try {
        const parsed = JSON.parse(this.state.errorInfo || "");
        if (parsed.error && parsed.error.includes("insufficient permissions")) {
          displayMessage = "You don't have permission to perform this action. Please make sure you are logged in correctly.";
        }
      } catch (e) {
        // Not a JSON error
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-brand-50 p-6 text-center">
          <div className="max-w-md w-full bg-white p-12 rounded-[40px] shadow-2xl border border-brand-100">
            <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center text-red-600 mx-auto mb-8">
              <AlertCircle size={40} />
            </div>
            <h2 className="text-3xl font-display text-brand-950 mb-4">Oops!</h2>
            <p className="text-brand-800 font-serif italic mb-8">{displayMessage}</p>
            <button 
              onClick={() => window.location.reload()}
              className="bg-brand-600 text-white px-8 py-4 rounded-full font-bold hover:bg-brand-700 transition-all"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

interface Meal {
  breakfast: string;
  lunch: string;
  dinner: string;
  snack: string;
}

interface DayPlan {
  day: number;
  meals: Meal;
  tips: string[];
}

interface DietPlan {
  title: string;
  summary: string;
  dailyPlans: DayPlan[];
  generalAdvice: string[];
}

export default function App() {
  const whatsappLink = "https://wa.me/message/6CGMJFOJJ35FM1";
  const phoneNumber = "+233 59 703 9975";

  // Auth State
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'phone'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authPhoneNumber, setAuthPhoneNumber] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [authError, setAuthError] = useState('');
  const [isAuthProcessing, setIsAuthProcessing] = useState(false);
  const [showFullSite, setShowFullSite] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [hasAccount, setHasAccount] = useState<boolean>(() => {
    return localStorage.getItem("frimpz_has_account") === "true";
  });

  // Diet Planner State
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<DietPlan | null>(null);
  const [pastPlans, setPastPlans] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [formData, setFormData] = useState({
    age: "",
    gender: "male",
    weight: "",
    height: "",
    goal: "weight-loss",
    activity: "moderate",
    dietaryRestrictions: ""
  });

  // Firebase Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setIsAuthLoading(false);
      if (currentUser) {
        setHasAccount(true);
        localStorage.setItem("frimpz_has_account", "true");
        // Create/Update user doc
        const userRef = doc(db, "users", currentUser.uid);
        try {
          await setDoc(userRef, {
            uid: currentUser.uid,
            email: currentUser.email,
            displayName: currentUser.displayName,
            photoURL: currentUser.photoURL,
            lastLogin: Timestamp.now(),
            role: "user"
          }, { merge: true });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, "users/" + currentUser.uid);
        }
        
        fetchPastPlans(currentUser.uid);
      }
    });
    return () => unsubscribe();
  }, []);

  // Test Connection
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if(error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
    testConnection();
  }, []);

  const fetchPastPlans = async (uid: string) => {
    const path = "dietPlans";
    try {
      const q = query(
        collection(db, path), 
        where("userId", "==", uid),
        orderBy("createdAt", "desc"),
        limit(5)
      );
      const querySnapshot = await getDocs(q);
      const plans = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPastPlans(plans);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    setIsAuthProcessing(true);
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
      setShowAuthModal(false);
    } catch (error: any) {
      console.error("Login error:", error);
      setAuthError(error.message || 'Google login failed');
    } finally {
      setIsAuthProcessing(false);
    }
  };

  const handleFacebookLogin = async () => {
    setAuthError('');
    setIsAuthProcessing(true);
    const provider = new FacebookAuthProvider();
    try {
      await signInWithPopup(auth, provider);
      setShowAuthModal(false);
    } catch (error: any) {
      console.error("Facebook login error:", error);
      setAuthError(error.message || 'Facebook login failed');
    } finally {
      setIsAuthProcessing(false);
    }
  };

  const handleAppleLogin = async () => {
    setAuthError('');
    setIsAuthProcessing(true);
    const provider = new OAuthProvider('apple.com');
    try {
      await signInWithPopup(auth, provider);
      setShowAuthModal(false);
    } catch (error: any) {
      console.error("Apple login error:", error);
      setAuthError(error.message || 'Apple login failed');
    } finally {
      setIsAuthProcessing(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsAuthProcessing(true);
    try {
      if (authMode === 'signup') {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        if (displayName) {
          await updateProfile(userCredential.user, { displayName });
        }
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      setShowAuthModal(false);
    } catch (error: any) {
      console.error("Email auth error:", error);
      setAuthError(error.message || 'Authentication failed');
    } finally {
      setIsAuthProcessing(false);
    }
  };

  const setupRecaptcha = () => {
    if ((window as any).recaptchaVerifier) return;
    (window as any).recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
      size: 'invisible',
    });
  };

  const handlePhoneSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsAuthProcessing(true);
    try {
      setupRecaptcha();
      const appVerifier = (window as any).recaptchaVerifier;
      const result = await signInWithPhoneNumber(auth, authPhoneNumber, appVerifier);
      setConfirmationResult(result);
    } catch (error: any) {
      console.error("Phone sign in error:", error);
      setAuthError(error.message || 'Phone sign in failed');
    } finally {
      setIsAuthProcessing(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    setAuthError('');
    setIsAuthProcessing(true);
    try {
      await confirmationResult.confirm(verificationCode);
      setShowAuthModal(false);
    } catch (error: any) {
      console.error("Verification error:", error);
      setAuthError(error.message || 'Invalid verification code');
    } finally {
      setIsAuthProcessing(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setPlan(null);
      setPastPlans([]);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const protectedAction = (callback: () => void) => {
    if (!user) {
      setShowAuthModal(true);
    } else {
      callback();
    }
  };

  const openConsultancy = () => {
    protectedAction(() => {
      window.open(whatsappLink, "_blank");
    });
  };

  const goToSection = (sectionId: string, protect: boolean = true) => {
    const action = () => {
      setShowFullSite(true);
      setTimeout(() => {
        const element = document.getElementById(sectionId);
        if (element) {
          element.scrollIntoView({ behavior: "smooth" });
        }
      }, 100);
    };

    if (protect) {
      protectedAction(action);
    } else {
      action();
    }
  };

  const plannerRef = useRef<HTMLDivElement>(null);

  const exportToText = () => {
    if (!plan) return;
    let text = `FRIMPZ THE MIXOLOGIST - DIET PLAN\n`;
    text += `================================\n\n`;
    text += `Title: ${plan.title}\n`;
    text += `Summary: ${plan.summary}\n\n`;
    text += `GENERAL ADVICE:\n`;
    plan.generalAdvice.forEach(advice => text += `- ${advice}\n`);
    text += `\nDAILY PLANS:\n`;
    plan.dailyPlans.forEach(day => {
      text += `\nDay ${day.day}:\n`;
      text += `- Breakfast: ${day.meals.breakfast}\n`;
      text += `- Lunch: ${day.meals.lunch}\n`;
      text += `- Dinner: ${day.meals.dinner}\n`;
      text += `- Snack: ${day.meals.snack}\n`;
      if (day.tips.length > 0) text += `- Pro Tip: ${day.tips[0]}\n`;
    });

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plan.title.replace(/\s+/g, '_')}_Diet_Plan.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportToPDF = () => {
    if (!plan) return;
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(22);
    doc.setTextColor(74, 125, 82); // brand-500
    doc.text("Frimpz the Mixologist", 105, 20, { align: "center" });
    
    doc.setFontSize(16);
    doc.setTextColor(32, 53, 37); // brand-900
    doc.text(plan.title, 105, 30, { align: "center" });
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Generated for: ${user?.displayName || "Valued Client"}`, 105, 38, { align: "center" });

    // Summary
    doc.setFontSize(12);
    doc.setTextColor(0);
    const splitSummary = doc.splitTextToSize(plan.summary, 180);
    doc.text(splitSummary, 15, 50);

    // General Advice
    let yPos = 50 + (splitSummary.length * 7);
    doc.setFontSize(14);
    doc.text("General Expert Advice", 15, yPos);
    yPos += 7;
    doc.setFontSize(10);
    plan.generalAdvice.forEach(advice => {
      const splitAdvice = doc.splitTextToSize(`• ${advice}`, 180);
      doc.text(splitAdvice, 15, yPos);
      yPos += (splitAdvice.length * 5);
    });

    // Daily Plans Table
    const tableData = plan.dailyPlans.map(day => [
      `Day ${day.day}`,
      day.meals.breakfast,
      day.meals.lunch,
      day.meals.dinner,
      day.meals.snack
    ]);

    autoTable(doc, {
      startY: yPos + 10,
      head: [['Day', 'Breakfast', 'Lunch', 'Dinner', 'Snack']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [74, 125, 82] },
      styles: { fontSize: 8, cellPadding: 3 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 15 } }
    });

    doc.save(`${plan.title.replace(/\s+/g, '_')}_Diet_Plan.pdf`);
  };

  const sharePlan = async () => {
    if (!plan) return;
    const shareData = {
      title: `My Diet Plan: ${plan.title}`,
      text: `Check out my personalized 30-day diet plan from Frimpz the Mixologist! ${plan.summary.substring(0, 100)}...`,
      url: window.location.href
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        console.error("Error sharing:", err);
      }
    } else {
      // Fallback: Copy to clipboard or open mail
      const mailtoUrl = `mailto:?subject=${encodeURIComponent(shareData.title)}&body=${encodeURIComponent(shareData.text + "\n\n" + shareData.url)}`;
      window.location.href = mailtoUrl;
    }
  };

  // Chatbot State
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<{ role: "user" | "model"; text: string }[]>([
    { role: "model", text: "Hello! I'm DIDIGOOD AI, your personal diet assistant. How can I help you with your nutrition today?" }
  ]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!chatInput.trim() || isChatLoading) return;

    const userMessage = chatInput.trim();
    setChatInput("");
    setChatMessages(prev => [...prev, { role: "user", text: userMessage }]);
    setIsChatLoading(true);

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          ...chatMessages.map(m => ({ role: m.role, parts: [{ text: m.text }] })),
          { role: "user", parts: [{ text: userMessage }] }
        ],
        config: {
          systemInstruction: `
            You are 'DIDIGOOD AI', a friendly and expert diet assistant for 'Frimpz the Mixologist'.
            Your mission is to provide real-time feedback and advice on nutrition, healthy eating, and dietary habits.
            
            CRITICAL GUIDELINES:
            1. Focus on Ghanaian nutrition and locally available ingredients (e.g., Kenkey, Banku, Fufu, Waakye, Kontomire, local fish, fruits like Mango, Papaya).
            2. Be encouraging, professional, and practical.
            3. If asked about Frimpz, mention he is a Ghanaian wellness advocate based in Accra and author of "Eat Clean: The Ultimate Smoothie Guide".
            4. Keep responses concise and easy to read.
            5. Always prioritize health and longevity.
          `
        }
      });

      const modelResponse = response.text || "I'm sorry, I couldn't process that. Could you try again?";
      setChatMessages(prev => [...prev, { role: "model", text: modelResponse }]);
      setTimeout(scrollToBottom, 100);
    } catch (error) {
      console.error("Chat error:", error);
      setChatMessages(prev => [...prev, { role: "model", text: "Oops! Something went wrong. Please try again later." }]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const generateDietPlan = async () => {
    setLoading(true);
    try {
      const prompt = `
        As a world-class expert nutritionist specializing in West African diets, generate a comprehensive 30-day dietary plan for a person with the following profile:
        - Age: ${formData.age}
        - Gender: ${formData.gender}
        - Weight: ${formData.weight}kg
        - Height: ${formData.height}cm
        - Goal: ${formData.goal} (weight-loss, weight-gain, or maintenance)
        - Activity Level: ${formData.activity}
        - Restrictions: ${formData.dietaryRestrictions || "None"}

        CRITICAL REQUIREMENTS:
        1. ONLY use foods and ingredients locally available in Ghana (e.g., Kenkey, Banku, Fufu, Waakye, Kontomire, Garden eggs, Plantain, Yam, Cassava, Millet, Sorghum, local fish, lean meats, local fruits like Mango, Papaya, Pineapple).
        2. The plan must be expert-level, nutritionally balanced, and tailored to the user's goal.
        3. Provide a 30-day menu. Each day should have Breakfast, Lunch, Dinner, and a Snack.
        4. Include specific tips for each day and general expert advice.
        5. Return the data in a strict JSON format.

        JSON Structure:
        {
          "title": "String",
          "summary": "String",
          "dailyPlans": [
            {
              "day": Number,
              "meals": {
                "breakfast": "String",
                "lunch": "String",
                "dinner": "String",
                "snack": "String"
              },
              "tips": ["String"]
            }
          ],
          "generalAdvice": ["String"]
        }
      `;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              dailyPlans: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    day: { type: Type.INTEGER },
                    meals: {
                      type: Type.OBJECT,
                      properties: {
                        breakfast: { type: Type.STRING },
                        lunch: { type: Type.STRING },
                        dinner: { type: Type.STRING },
                        snack: { type: Type.STRING }
                      }
                    },
                    tips: { type: Type.ARRAY, items: { type: Type.STRING } }
                  }
                }
              },
              generalAdvice: { type: Type.ARRAY, items: { type: Type.STRING } }
            }
          }
        }
      });

      const result = JSON.parse(response.text || "{}");
      
      // Save to Firestore if logged in
      if (user) {
        const path = "dietPlans";
        try {
          await addDoc(collection(db, path), {
            userId: user.uid,
            ...result,
            formData,
            createdAt: Timestamp.now()
          });
          fetchPastPlans(user.uid);
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }

      setPlan(result);
      setStep(3);
    } catch (error) {
      console.error("Error generating plan:", error);
      alert("Failed to generate plan. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-brand-50 selection:bg-brand-200 selection:text-brand-900">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-brand-50/80 backdrop-blur-md border-b border-brand-100">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-brand-600 rounded-full flex items-center justify-center text-white">
              <Leaf size={20} />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-brand-900">
              Frimpz <span className="text-brand-600 font-normal italic"> the Mixologist</span>
            </span>
          </div>
          
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-brand-800">
            <button 
              onClick={() => setShowFullSite(false)} 
              className="hover:text-brand-600 transition-colors flex items-center gap-1.5"
            >
              <Home size={16} />
              Home
            </button>
            <button 
              onClick={() => goToSection('about', false)} 
              className="hover:text-brand-600 transition-colors"
            >
              About
            </button>
            <button 
              onClick={() => goToSection('planner', true)} 
              className="hover:text-brand-600 transition-colors"
            >
              Dietary Planner
            </button>
            <button 
              onClick={() => goToSection('book', true)} 
              className="hover:text-brand-600 transition-colors"
            >
              The Smoothie Guide
            </button>
            <button 
              onClick={() => goToSection('contact', false)} 
              className="hover:text-brand-600 transition-colors"
            >
              Contact
            </button>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-6">
              {isAuthLoading ? (
                <Loader2 className="animate-spin text-brand-600" size={20} />
              ) : user ? (
                <div className="flex items-center gap-4 pl-4 border-l border-brand-200">
                  <div className="text-right hidden lg:block">
                    <p className="text-xs font-bold text-brand-950 leading-none mb-1">{user.displayName}</p>
                    <p className="text-[10px] text-brand-500 uppercase tracking-widest font-medium">Wellness Member</p>
                  </div>
                  <div className="relative group">
                    <img 
                      src={user.photoURL || "https://api.dicebear.com/7.x/avataaars/svg?seed=" + user.uid} 
                      alt={user.displayName || ""} 
                      className="w-10 h-10 rounded-full border-2 border-brand-200 shadow-sm group-hover:border-brand-600 transition-all duration-300 cursor-pointer" 
                    />
                    <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-green-500 border-2 border-white rounded-full" />
                  </div>
                  <button 
                    onClick={handleLogout} 
                    className="text-brand-400 hover:text-red-600 transition-colors p-2 rounded-full hover:bg-red-50"
                    title="Logout"
                  >
                    <LogOut size={18} />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setShowAuthModal(true)}
                    className="bg-brand-600 text-white px-5 py-2 rounded-full text-xs font-bold hover:bg-brand-700 transition-all shadow-md flex items-center gap-1.5 active:scale-95"
                  >
                    <LogIn size={14} />
                    Sign In
                  </button>
                  <button 
                    onClick={() => setShowAuthModal(true)}
                    className="bg-white border border-brand-200 text-brand-900 px-5 py-2 rounded-full text-xs font-bold hover:bg-brand-50 transition-all shadow-sm flex items-center gap-1.5 active:scale-95"
                  >
                    <UserPlus size={14} />
                    Sign Up
                  </button>
                </div>
              )}
            </div>

            <button 
              className="md:hidden p-2 text-brand-900 hover:bg-brand-100 rounded-xl transition-colors"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
            >
              {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>

            <button 
              onClick={openConsultancy}
              className="hidden lg:flex bg-brand-950 text-white px-8 py-2.5 rounded-full text-sm font-bold hover:bg-brand-900 transition-all shadow-xl items-center gap-2 active:scale-95"
            >
              Consultancy
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        <AnimatePresence>
          {isMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden bg-white border-b border-brand-100 overflow-hidden"
            >
              <div className="px-6 py-8 flex flex-col gap-6">
                {showFullSite && (
                  <>
                    <button 
                      onClick={() => { setShowFullSite(false); setIsMenuOpen(false); }} 
                      className="text-lg font-medium text-brand-900 flex items-center gap-2"
                    >
                      <Home size={20} />
                      Home
                    </button>
                    <a href="#about" onClick={() => setIsMenuOpen(false)} className="text-lg font-medium text-brand-900">About</a>
                    <a href="#planner" onClick={() => setIsMenuOpen(false)} className="text-lg font-medium text-brand-900">Diet Planner</a>
                    <a href="#book" onClick={() => setIsMenuOpen(false)} className="text-lg font-medium text-brand-900">The Book</a>
                    <a href="#contact" onClick={() => setIsMenuOpen(false)} className="text-lg font-medium text-brand-900">Contact</a>
                  </>
                )}
                <div className="pt-4 border-t border-brand-50 flex flex-col gap-4">
                  {user ? (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <img src={user.photoURL || ""} alt={user.displayName || ""} className="w-10 h-10 rounded-full border border-brand-200" />
                        <span className="font-medium text-brand-900">{user.displayName}</span>
                      </div>
                      <button onClick={handleLogout} className="text-brand-600 p-2">
                        <LogOut size={20} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <button 
                        onClick={() => { setShowAuthModal(true); setIsMenuOpen(false); }}
                        className="w-full bg-brand-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2"
                      >
                        <LogIn size={20} />
                        Sign In
                      </button>
                      <button 
                        onClick={() => { setShowAuthModal(true); setIsMenuOpen(false); }}
                        className="w-full bg-white border border-brand-200 text-brand-900 py-3 rounded-xl font-bold flex items-center justify-center gap-2"
                      >
                        <UserPlus size={20} />
                        Sign Up
                      </button>
                    </div>
                  )}
                  <a 
                    href={whatsappLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full bg-brand-950 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2"
                  >
                    Consultancy
                  </a>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      <main>
        {/* Hero Section / Landing Page */}
        <section className={`relative overflow-hidden transition-all duration-1000 ${showFullSite ? 'pt-52 pb-36 px-6' : 'min-h-screen flex items-center px-6 pt-20'}`}>
          {/* Background Decorative Elements */}
          <div className="absolute inset-0 -z-10">
            <img 
              src="https://images.unsplash.com/photo-1490818387583-1baba5e638af?auto=format&fit=crop&w=2000&q=80" 
              alt="Wellness Background" 
              className="w-full h-full object-cover opacity-[0.03]"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-brand-50/50 via-brand-50 to-brand-50" />
          </div>

          <div className="max-w-7xl mx-auto w-full relative z-10 text-center lg:text-left mb-[100px]">
            <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center mb-20">
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: "easeOut" }}
                className="flex flex-col items-center lg:items-start"
              >
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-brand-100 text-brand-700 text-[10px] font-bold uppercase tracking-[0.2em] mb-8 shadow-sm">
                  <Droplets size={14} className="text-brand-500" />
                  The Art of Clean Living
                </div>
                <h1 className="text-5xl md:text-7xl lg:text-9xl font-display leading-[0.9] text-brand-950 mb-10">
                  Eat Clean. <br />
                  <span className="text-brand-600 italic font-normal">Live Better.</span>
                </h1>
                <p className="text-xl md:text-2xl text-brand-800 max-w-lg mb-12 leading-relaxed font-serif italic opacity-90 mx-auto lg:mx-0">
                  “Your health is not built in a day, but it is shaped by what you choose every day. Let your body thank you for it.”
                </p>
                <div className="flex flex-wrap justify-center lg:justify-start gap-6">
                  {!showFullSite ? (
                    <button 
                      onClick={() => protectedAction(() => setShowFullSite(true))}
                      className="group bg-brand-900 text-white px-12 py-6 rounded-full text-xl font-bold hover:bg-brand-950 transition-all flex items-center gap-4 shadow-2xl shadow-brand-900/20 active:scale-95"
                    >
                      GET STARTED
                      <ArrowRight size={24} className="group-hover:translate-x-1 transition-transform" />
                    </button>
                  ) : (
                    <>
                      <button 
                        onClick={openConsultancy}
                        className="group bg-brand-900 text-white px-10 py-5 rounded-full text-lg font-bold hover:bg-brand-950 transition-all flex items-center gap-3 shadow-xl shadow-brand-900/10 active:scale-95"
                      >
                        Start Your Journey
                        <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                      </button>
                      <button 
                        onClick={() => goToSection('book', true)}
                        className="bg-white border border-brand-200 text-brand-900 px-10 py-5 rounded-full text-lg font-bold hover:bg-brand-50 transition-all flex items-center gap-3 active:scale-95"
                      >
                        Explore the Guide
                      </button>
                    </>
                  )}
                </div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, scale: 0.95, y: 30 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 1, delay: 0.2 }}
                className="relative w-full max-w-2xl mx-auto lg:max-w-none"
              >
                <div className="aspect-video rounded-[48px] overflow-hidden shadow-[0_32px_64px_-12px_rgba(0,0,0,0.2)] border-[12px] border-white relative z-10 bg-brand-900 group">
                  <iframe 
                    className="w-full h-full"
                    src="https://www.youtube.com/embed/SuNc0QRTvGA" 
                    title="Frimpz the Mixologist Mission" 
                    frameBorder="0" 
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" 
                    referrerPolicy="strict-origin-when-cross-origin" 
                    allowFullScreen
                  ></iframe>
                  <div className="absolute inset-0 pointer-events-none border border-white/10 rounded-[36px]" />
                </div>
                
                {/* Floating Badge */}
                <motion.div 
                  animate={{ y: [0, -10, 0] }}
                  transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute -top-6 -right-6 z-20 bg-white p-6 rounded-3xl shadow-xl border border-brand-50 hidden md:block"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-brand-100 rounded-2xl flex items-center justify-center text-brand-600">
                      <Target size={24} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-brand-950 uppercase tracking-widest">Expert Advice</p>
                      <p className="text-[10px] text-brand-500 font-serif italic">Prescribed for Longevity</p>
                    </div>
                  </div>
                </motion.div>

                {/* Decorative elements */}
                <div className="absolute -top-20 -right-20 w-80 h-80 bg-brand-200 rounded-full blur-[100px] opacity-40 -z-10" />
                <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-brand-300 rounded-full blur-[100px] opacity-30 -z-10" />
              </motion.div>
            </div>

            {!showFullSite && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 1, duration: 0.8 }}
                className="relative grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-12 border-t border-brand-200 pt-20 w-full"
              >
                {/* Floating Decorative Elements */}
                <motion.div 
                  animate={{ 
                    y: [0, -10, 0],
                    rotate: [0, 5, 0]
                  }}
                  transition={{ 
                    duration: 4, 
                    repeat: Infinity, 
                    ease: "easeInOut" 
                  }}
                  className="absolute -top-6 -left-4 w-12 h-12 bg-brand-100 rounded-full blur-xl opacity-60 -z-10"
                />
                <motion.div 
                  animate={{ 
                    y: [0, 15, 0],
                    scale: [1, 1.1, 1]
                  }}
                  transition={{ 
                    duration: 5, 
                    repeat: Infinity, 
                    ease: "easeInOut",
                    delay: 1
                  }}
                  className="absolute top-10 right-1/4 w-16 h-16 bg-brand-200 rounded-full blur-2xl opacity-40 -z-10"
                />

                <motion.div 
                  whileHover={{ y: -5 }}
                  className="group cursor-default"
                >
                  <motion.p 
                    animate={{ scale: [1, 1.02, 1] }}
                    transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
                    className="text-3xl font-display text-brand-950 font-bold group-hover:text-brand-600 transition-colors"
                  >
                    1,000+
                  </motion.p>
                  <p className="text-xs text-brand-500 uppercase tracking-widest font-bold">Clients</p>
                </motion.div>
                <motion.div 
                  whileHover={{ y: -5 }}
                  className="group cursor-default"
                >
                  <motion.p 
                    animate={{ scale: [1, 1.02, 1] }}
                    transition={{ duration: 3, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
                    className="text-3xl font-display text-brand-950 font-bold group-hover:text-brand-600 transition-colors"
                  >
                    100%
                  </motion.p>
                  <p className="text-xs text-brand-500 uppercase tracking-widest font-bold">Natural</p>
                </motion.div>
                <motion.div 
                  whileHover={{ y: -5 }}
                  className="group cursor-default"
                >
                  <motion.p 
                    animate={{ scale: [1, 1.02, 1] }}
                    transition={{ duration: 3, repeat: Infinity, ease: "easeInOut", delay: 1 }}
                    className="text-3xl font-display text-brand-950 font-bold group-hover:text-brand-600 transition-colors"
                  >
                    24/7
                  </motion.p>
                  <p className="text-xs text-brand-500 uppercase tracking-widest font-bold">Support</p>
                </motion.div>
              </motion.div>
            )}
          </div>
        </section>

        {showFullSite && (
          <>
            {/* Diet Planner Section */}
            <section id="planner" className="py-40 px-6 bg-brand-100/50" ref={plannerRef}>
              <div className="max-w-5xl mx-auto">
                <div className="text-center mb-24">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-200 text-brand-700 text-xs font-bold uppercase tracking-wider mb-4">
                    <Calculator size={14} />
                    Expert Prescribed
                  </div>
                  <h2 className="text-5xl font-display text-brand-950 mb-4">30-Day <span className="text-brand-600 italic">Personalized Menu</span></h2>
                  <p className="text-xl text-brand-800 font-serif italic max-w-2xl mx-auto">
                    Get a world-class dietary plan using only locally available Ghanaian ingredients, tailored to your specific health goals.
                  </p>
                  
                  {!user && !isAuthLoading && (
                    <div className="mt-6 p-4 bg-brand-50 border border-brand-200 rounded-2xl inline-flex items-center gap-3 text-brand-700 text-sm font-medium">
                      <AlertCircle size={18} />
                      <span>Login to save your plans and track your progress!</span>
                      <button onClick={() => setShowAuthModal(true)} className="text-brand-600 font-bold hover:underline">Login Now</button>
                    </div>
                  )}

                  {user && pastPlans.length > 0 && (
                    <div className="mt-6 flex justify-center">
                      <button 
                        onClick={() => setShowHistory(!showHistory)}
                        className="flex items-center gap-2 text-brand-600 font-bold hover:bg-brand-100 px-4 py-2 rounded-full transition-all"
                      >
                        <History size={18} />
                        {showHistory ? "Hide History" : "View Past Plans"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Planner Form/Results logic remains here */}
                {/* ... (rest of the planner code) ... */}

            <AnimatePresence>
              {showHistory && user && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-12 overflow-hidden"
                >
                  <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {pastPlans.map((p) => (
                      <button 
                        key={p.id}
                        onClick={() => {
                          setPlan(p);
                          setStep(3);
                          setShowHistory(false);
                        }}
                        className="p-6 bg-white border border-brand-100 rounded-3xl text-left hover:border-brand-300 transition-all shadow-sm group"
                      >
                        <p className="text-xs font-bold text-brand-400 uppercase mb-1">
                          {p.createdAt?.toDate().toLocaleDateString()}
                        </p>
                        <h5 className="font-display text-brand-900 font-bold group-hover:text-brand-600 transition-colors">{p.title}</h5>
                        <p className="text-xs text-brand-600 mt-2 italic">{p.formData?.goal}</p>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="bg-white rounded-[40px] shadow-2xl border border-brand-100 overflow-hidden">
              <AnimatePresence mode="wait">
                {step === 1 && (
                  <motion.div 
                    key="step1"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="p-8 md:p-12"
                  >
                    <div className="grid md:grid-cols-2 gap-8">
                      <div className="space-y-6">
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-brand-900 uppercase tracking-wider flex items-center gap-2">
                            <User size={14} /> Age
                          </label>
                          <input 
                            type="number" 
                            name="age"
                            value={formData.age}
                            onChange={handleInputChange}
                            placeholder="e.g. 28"
                            className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-brand-900 uppercase tracking-wider">Gender</label>
                          <select 
                            name="gender"
                            value={formData.gender}
                            onChange={handleInputChange}
                            className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                          >
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <label className="text-sm font-bold text-brand-900 uppercase tracking-wider text-xs">Weight (kg)</label>
                            <input 
                              type="number" 
                              name="weight"
                              value={formData.weight}
                              onChange={handleInputChange}
                              placeholder="75"
                              className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-bold text-brand-900 uppercase tracking-wider text-xs">Height (cm)</label>
                            <input 
                              type="number" 
                              name="height"
                              value={formData.height}
                              onChange={handleInputChange}
                              placeholder="175"
                              className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="space-y-6">
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-brand-900 uppercase tracking-wider flex items-center gap-2">
                            <Target size={14} /> Your Goal
                          </label>
                          <select 
                            name="goal"
                            value={formData.goal}
                            onChange={handleInputChange}
                            className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                          >
                            <option value="weight-loss">Weight Loss</option>
                            <option value="weight-gain">Weight Gain</option>
                            <option value="muscle-build">Muscle Building</option>
                            <option value="maintenance">Maintenance</option>
                          </select>
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-brand-900 uppercase tracking-wider">Activity Level</label>
                          <select 
                            name="activity"
                            value={formData.activity}
                            onChange={handleInputChange}
                            className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                          >
                            <option value="sedentary">Sedentary (Little/No exercise)</option>
                            <option value="moderate">Moderate (3-5 days/week)</option>
                            <option value="active">Active (6-7 days/week)</option>
                          </select>
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-brand-900 uppercase tracking-wider">Dietary Restrictions</label>
                          <textarea 
                            name="dietaryRestrictions"
                            value={formData.dietaryRestrictions}
                            onChange={handleInputChange}
                            placeholder="e.g. No seafood, Vegan, Diabetic friendly..."
                            className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all h-24 resize-none"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="mt-12 flex justify-center">
                      <button 
                        onClick={() => setStep(2)}
                        disabled={!formData.age || !formData.weight || !formData.height}
                        className="bg-brand-600 text-white px-12 py-5 rounded-full text-xl font-bold hover:bg-brand-700 transition-all shadow-xl disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-3"
                      >
                        Review Profile
                        <ArrowRight size={24} />
                      </button>
                    </div>
                  </motion.div>
                )}

                {step === 2 && (
                  <motion.div 
                    key="step2"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="p-8 md:p-12 text-center"
                  >
                    <div className="max-w-md mx-auto space-y-8">
                      <div className="w-20 h-20 bg-brand-100 rounded-full flex items-center justify-center text-brand-600 mx-auto">
                        <CheckCircle2 size={40} />
                      </div>
                      <h3 className="text-3xl font-display text-brand-950">Ready to Generate?</h3>
                      <div className="bg-brand-50 p-6 rounded-3xl text-left space-y-2 text-brand-800 font-medium">
                        <p>Profile: {formData.gender}, {formData.age} yrs</p>
                        <p>Goal: {formData.goal.replace('-', ' ')}</p>
                        <p>Activity: {formData.activity}</p>
                      </div>
                      <div className="flex flex-col gap-4">
                        <button 
                          onClick={generateDietPlan}
                          disabled={loading}
                          className="w-full bg-brand-600 text-white px-8 py-5 rounded-full text-xl font-bold hover:bg-brand-700 transition-all shadow-xl flex items-center justify-center gap-3"
                        >
                          {loading ? (
                            <>
                              <Loader2 className="animate-spin" size={24} />
                              Consulting Expert AI...
                            </>
                          ) : (
                            <>
                              Generate 30-Day Plan
                              <Utensils size={24} />
                            </>
                          )}
                        </button>
                        <button 
                          onClick={() => setStep(1)}
                          disabled={loading}
                          className="text-brand-600 font-bold hover:underline"
                        >
                          Edit Profile
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {step === 3 && plan && (
                  <motion.div 
                    key="step3"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-8 md:p-12"
                  >
                    <div className="flex flex-col md:flex-row justify-between items-start gap-8 mb-12">
                      <div className="flex-1">
                        <h3 className="text-4xl font-display text-brand-950 mb-4">{plan.title}</h3>
                        <p className="text-brand-800 font-serif italic text-lg leading-relaxed">{plan.summary}</p>
                        
                        <div className="flex flex-wrap gap-3 mt-8">
                          <button 
                            onClick={exportToPDF}
                            className="flex items-center gap-2 bg-brand-600 text-white px-5 py-2.5 rounded-full text-sm font-bold hover:bg-brand-700 transition-all shadow-md active:scale-95"
                          >
                            <FileText size={16} />
                            Download PDF
                          </button>
                          <button 
                            onClick={exportToText}
                            className="flex items-center gap-2 bg-white border border-brand-200 text-brand-900 px-5 py-2.5 rounded-full text-sm font-bold hover:bg-brand-50 transition-all shadow-sm active:scale-95"
                          >
                            <Download size={16} />
                            Download Text
                          </button>
                          <button 
                            onClick={sharePlan}
                            className="flex items-center gap-2 bg-brand-950 text-white px-5 py-2.5 rounded-full text-sm font-bold hover:bg-brand-900 transition-all shadow-md active:scale-95"
                          >
                            <Share2 size={16} />
                            Share Plan
                          </button>
                        </div>
                      </div>
                      <button 
                        onClick={() => setStep(1)}
                        className="bg-brand-100 text-brand-600 px-6 py-3 rounded-full font-bold hover:bg-brand-200 transition-all flex items-center gap-2"
                      >
                        New Plan
                      </button>
                    </div>

                    <div className="grid gap-6 mb-12">
                      <div className="bg-brand-900 text-white p-8 rounded-[32px] shadow-xl">
                        <h4 className="text-2xl font-display mb-6 flex items-center gap-3">
                          <AlertCircle size={24} className="text-brand-400" />
                          Expert Advice
                        </h4>
                        <ul className="grid md:grid-cols-2 gap-4">
                          {plan.generalAdvice.map((advice, i) => (
                            <li key={i} className="flex items-start gap-3 text-brand-100 text-sm italic font-serif">
                              <div className="w-1.5 h-1.5 rounded-full bg-brand-400 mt-2 shrink-0" />
                              {advice}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="space-y-8 max-h-[600px] overflow-y-auto pr-4 custom-scrollbar">
                      {plan.dailyPlans.map((day) => (
                        <div key={day.day} className="bg-brand-50 rounded-[32px] p-8 border border-brand-100">
                          <div className="flex items-center gap-4 mb-6">
                            <div className="w-12 h-12 bg-brand-600 text-white rounded-2xl flex items-center justify-center font-display text-2xl font-bold">
                              {day.day}
                            </div>
                            <h4 className="text-2xl font-display text-brand-950 italic">Day {day.day} Menu</h4>
                          </div>
                          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
                            <div className="space-y-2">
                              <p className="text-xs font-bold text-brand-600 uppercase tracking-widest">Breakfast</p>
                              <p className="text-brand-900 font-medium">{day.meals.breakfast}</p>
                            </div>
                            <div className="space-y-2">
                              <p className="text-xs font-bold text-brand-600 uppercase tracking-widest">Lunch</p>
                              <p className="text-brand-900 font-medium">{day.meals.lunch}</p>
                            </div>
                            <div className="space-y-2">
                              <p className="text-xs font-bold text-brand-600 uppercase tracking-widest">Dinner</p>
                              <p className="text-brand-900 font-medium">{day.meals.dinner}</p>
                            </div>
                            <div className="space-y-2">
                              <p className="text-xs font-bold text-brand-600 uppercase tracking-widest">Snack</p>
                              <p className="text-brand-900 font-medium">{day.meals.snack}</p>
                            </div>
                          </div>
                          {day.tips.length > 0 && (
                            <div className="mt-6 pt-6 border-t border-brand-200">
                              <p className="text-xs font-bold text-brand-400 uppercase tracking-widest mb-2">Pro Tip</p>
                              <p className="text-brand-700 italic font-serif text-sm">{day.tips[0]}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* Book Section */}
        <section id="book" className="py-40 bg-brand-900 text-brand-50 px-6">
          <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-20 lg:gap-32 items-center text-center lg:text-left">
            <motion.div
              whileInView={{ opacity: 1, y: 0 }}
              initial={{ opacity: 0, y: 20 }}
              viewport={{ once: true }}
              className="order-2 lg:order-1"
            >
              <div className="aspect-[3/4] max-w-md mx-auto bg-brand-800 rounded-lg shadow-2xl border border-brand-700 p-1 flex flex-col relative overflow-hidden group">
                <img 
                  src="https://images.unsplash.com/photo-1505253716362-afaea1d3d1af?auto=format&fit=crop&w=800&q=80" 
                  alt="Eat Clean: The Ultimate Smoothie Guide" 
                  className="w-full h-full object-cover rounded-md opacity-80 group-hover:opacity-100 transition-opacity"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center p-12 text-center bg-brand-900/40 backdrop-blur-[2px]">
                  <BookOpen size={48} className="mb-6 text-brand-300" />
                  <h3 className="text-3xl font-display font-bold mb-4 leading-tight">Eat Clean: The Ultimate Smoothie Guide</h3>
                  <p className="text-brand-200 font-serif italic">By Frimpz the Mixologist</p>
                </div>
              </div>
            </motion.div>

            <div className="order-1 lg:order-2">
              <h2 className="text-5xl md:text-6xl font-display mb-8">The Ultimate <span className="text-brand-400 italic">Smoothie Guide</span></h2>
              <p className="text-xl text-brand-200 mb-8 leading-relaxed font-serif italic max-w-2xl mx-auto lg:mx-0">
                “Eat Clean” is a transformative resource designed to help individuals detox, nourish their bodies, and build sustainable healthy habits through simple, delicious recipes.
              </p>
              <ul className="space-y-4 mb-10 inline-block text-left">
                {[
                  "50+ Signature Smoothie Recipes",
                  "Ghanaian Superfood Integrations",
                  "Detox & Energy Boosting Blends",
                  "Personalized Nutrition Tips"
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-3 text-brand-100">
                    <div className="w-6 h-6 rounded-full bg-brand-500/20 flex items-center justify-center text-brand-400">
                      <ChevronRight size={16} />
                    </div>
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <button className="bg-brand-500 text-white px-8 py-4 rounded-full text-lg font-medium hover:bg-brand-400 transition-all shadow-lg shadow-brand-950/50">
                  Get Your Copy Now
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Diet Gallery Section */}
        <section className="py-40 px-6 bg-brand-50">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-24">
              <h2 className="text-5xl font-display text-brand-950 mb-4">The <span className="text-brand-600 italic">Clean Diet</span></h2>
              <p className="text-xl text-brand-800 font-serif italic max-w-2xl mx-auto">
                A glimpse into the vibrant, nutrient-rich lifestyle that fuels longevity and energy.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {[
                {
                  url: "https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80",
                  title: "Fresh Ingredients"
                },
                {
                  url: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80",
                  title: "Nutrient Dense"
                },
                {
                  url: "https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&w=800&q=80",
                  title: "Balanced Living"
                }
              ].map((img, i) => (
                <motion.div
                  key={i}
                  whileInView={{ opacity: 1, y: 0 }}
                  initial={{ opacity: 0, y: 20 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.2 }}
                  className="group relative aspect-square rounded-3xl overflow-hidden shadow-xl"
                >
                  <img 
                    src={img.url} 
                    alt={img.title} 
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-brand-950/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-8">
                    <p className="text-white font-display text-2xl">{img.title}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* About / Philosophy */}
        <section id="about" className="py-40 px-6 bg-white">
          <div className="max-w-6xl mx-auto">
            <motion.div
              whileInView={{ opacity: 1, y: 0 }}
              initial={{ opacity: 0, y: 20 }}
              viewport={{ once: true }}
              className="grid lg:grid-cols-2 gap-20 items-center text-center lg:text-left"
            >
              <div className="space-y-6">
                <h2 className="text-5xl font-display text-brand-950">About <span className="text-brand-600 italic">Frimpz</span></h2>
                <div className="space-y-4 text-brand-800 font-serif italic text-lg leading-relaxed max-w-2xl mx-auto lg:mx-0">
                  <p>
                    Frimpz the Mixologist is a passionate Ghanaian wellness advocate dedicated to helping people live longer, healthier lives through the power of clean nutrition. Based in Accra, he has built a growing community around one simple belief — what you consume daily shapes your energy, your body, and your future.
                  </p>
                  <p>
                    With a love for natural ingredients and functional nutrition, Frimpz specializes in crafting nutrient-rich smoothies and guiding individuals toward healthier lifestyle choices. His approach is practical, culturally relevant, and easy to adopt, making healthy living accessible to everyone.
                  </p>
                  <p>
                    Beyond his book, Frimpz offers personalized consultation to help clients understand their bodies, improve their diet, and achieve long-term wellness goals. Whether you're just starting your health journey or looking to refine your lifestyle, he provides the guidance you need to make lasting change.
                  </p>
                </div>
              </div>
              <div className="relative max-w-md mx-auto lg:max-w-none">
                <div className="aspect-square rounded-2xl overflow-hidden shadow-2xl border-8 border-brand-50">
                  <img 
                    src="https://images.unsplash.com/photo-1522529599102-193c0d76b5b6?auto=format&fit=crop&w=800&q=80" 
                    alt="Frimpz the Mixologist" 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="absolute -bottom-6 -right-6 bg-brand-600 text-white p-6 rounded-xl shadow-xl">
                  <p className="font-display text-2xl">Accra, Ghana</p>
                  <p className="text-brand-100 text-sm italic">Wellness Advocate</p>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-32 px-6">
          <div className="max-w-5xl mx-auto bg-brand-600 rounded-[40px] p-16 md:p-24 text-center text-white relative overflow-hidden shadow-2xl">
            <div className="relative z-10">
              <h2 className="text-4xl md:text-6xl font-display mb-8">Ready to transform <br />your health?</h2>
              <p className="text-xl text-brand-100 mb-12 max-w-2xl mx-auto font-serif italic">
                Achieve your long-term wellness goals with personalized guidance. Understand your body and improve your diet today.
              </p>
              <a 
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 bg-white text-brand-600 px-10 py-5 rounded-full text-xl font-bold hover:bg-brand-50 transition-all shadow-xl"
              >
                <MessageCircle size={24} />
                Chat on WhatsApp
              </a>
            </div>
            {/* Background pattern */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl" />
            <div className="absolute bottom-0 left-0 w-64 h-64 bg-brand-900/20 rounded-full translate-y-1/2 -translate-x-1/2 blur-3xl" />
          </div>
        </section>
          </>
        )}
      </main>

      <footer id="contact" className="bg-brand-950 text-white py-32 px-6 relative overflow-hidden">
        {/* Decorative background */}
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-brand-600 via-brand-400 to-brand-600" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-brand-600/10 rounded-full blur-[100px]" />
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-brand-400/5 rounded-full blur-[100px]" />

        <div className="max-w-7xl mx-auto relative z-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-12 lg:gap-16 mb-20">
            <div className="sm:col-span-2">
              <div className="flex items-center gap-3 mb-8">
                <div className="w-12 h-12 bg-brand-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-brand-600/20">
                  <Leaf size={24} />
                </div>
                <span className="font-display text-3xl font-bold tracking-tight">
                  Frimpz <span className="text-brand-400 font-normal italic">Mixologist</span>
                </span>
              </div>
              <p className="text-brand-200 max-w-sm mb-10 text-lg font-serif italic leading-relaxed">
                “Empowering Ghanaians to live long and healthy lives through the art of clean mixology and functional nutrition.”
              </p>
              <div className="flex gap-4">
                {[
                  { icon: Instagram, label: "Instagram" },
                  { icon: Twitter, label: "Twitter" },
                  { icon: MessageCircle, label: "WhatsApp" }
                ].map((social, idx) => (
                  <a 
                    key={idx}
                    href="#" 
                    className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-brand-200 hover:bg-brand-600 hover:text-white hover:border-brand-600 transition-all duration-300 group"
                  >
                    <social.icon size={20} className="group-hover:scale-110 transition-transform" />
                  </a>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-bold text-white mb-8 uppercase text-xs tracking-[0.2em]">Contact & Location</h4>
              <ul className="space-y-6">
                <li className="flex items-start gap-4 text-brand-200 group cursor-pointer hover:text-white transition-colors">
                  <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center shrink-0 group-hover:bg-brand-600/20">
                    <Phone size={18} className="text-brand-400" />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-brand-500 mb-1">Call Us</p>
                    <p className="font-medium">{phoneNumber}</p>
                  </div>
                </li>
                <li className="flex items-start gap-4 text-brand-200 group cursor-pointer hover:text-white transition-colors">
                  <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center shrink-0 group-hover:bg-brand-600/20">
                    <MapPin size={18} className="text-brand-400" />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-brand-500 mb-1">Visit Us</p>
                    <p className="font-medium">Accra, Ghana</p>
                  </div>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-bold text-white mb-8 uppercase text-xs tracking-[0.2em]">Quick Navigation</h4>
              <ul className="space-y-4">
                {[
                  { label: "About Frimpz", action: () => goToSection('about', false) },
                  { label: "The Smoothie Guide", action: () => goToSection('book', true) },
                  { label: "Dietary Planner", action: () => goToSection('planner', true) },
                  { label: "Consultancy", action: openConsultancy }
                ].map((link, idx) => (
                  <li key={idx}>
                    <button 
                      onClick={link.action}
                      className="text-brand-300 hover:text-brand-400 transition-colors flex items-center gap-2 group text-left"
                    >
                      <ChevronRight size={14} className="group-hover:translate-x-1 transition-transform" />
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Captivating CTA Banner */}
          <div className="bg-gradient-to-r from-brand-900 to-brand-800 rounded-[32px] p-10 md:p-16 flex flex-col md:flex-row items-center justify-between gap-10 border border-white/5 shadow-2xl mt-[100px] mb-[100px] ml-[100px]">
            <div className="text-center md:text-left">
              <h3 className="text-3xl md:text-4xl font-display mb-4">Start your wellness journey today.</h3>
              <p className="text-brand-300 font-serif italic text-lg">Join over 1,000+ Ghanaians living their best lives.</p>
            </div>
            <button 
              onClick={openConsultancy}
              className="bg-brand-600 text-white px-12 py-5 rounded-full text-xl font-bold hover:bg-brand-700 transition-all shadow-xl shadow-brand-600/20 active:scale-95 whitespace-nowrap"
            >
              Book Consultation
            </button>
          </div>

          <div className="mt-20 pt-10 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-6 text-brand-500 text-xs tracking-widest uppercase">
            <p>&copy; {new Date().getFullYear()} Frimpz the Mixologist. All rights reserved.</p>
            <div className="flex gap-8">
              <a href="#" className="hover:text-white transition-colors">Privacy Policy</a>
              <a href="#" className="hover:text-white transition-colors">Terms of Service</a>
            </div>
          </div>
        </div>
      </footer>

      {/* Auth Modal */}
      <AnimatePresence>
        {showAuthModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isAuthProcessing) setShowAuthModal(false);
              }}
              className="absolute inset-0 bg-brand-950/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white w-full max-w-md rounded-[40px] shadow-2xl overflow-hidden border border-brand-100 max-h-[90vh] overflow-y-auto custom-scrollbar"
            >
              <div className="p-8 md:p-12">
                <div className="text-center mb-8">
                  <div className="w-16 h-16 bg-brand-100 rounded-2xl flex items-center justify-center text-brand-600 mx-auto mb-6">
                    {authMode === 'phone' ? <Smartphone size={32} /> : <UserPlus size={32} />}
                  </div>
                  <h3 className="text-2xl font-display text-brand-950 mb-2">
                    {authMode === 'signup' ? 'Create Account' : authMode === 'phone' ? 'Phone Sign In' : 'Welcome Back'}
                  </h3>
                  <p className="text-brand-500 text-sm font-serif italic">
                    {authMode === 'phone' ? 'Enter your number to receive a code' : 'Access your personalized wellness journey'}
                  </p>
                </div>

                {authError && (
                  <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-2xl flex items-center gap-3 text-red-600 text-sm">
                    <AlertCircle size={18} className="shrink-0" />
                    <p>{authError}</p>
                  </div>
                )}

                {authMode === 'phone' ? (
                  <div className="space-y-4">
                    {!confirmationResult ? (
                      <form onSubmit={handlePhoneSignIn} className="space-y-4">
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase tracking-widest font-bold text-brand-400 ml-4">Phone Number</label>
                          <div className="relative">
                            <Smartphone className="absolute left-5 top-1/2 -translate-y-1/2 text-brand-300" size={18} />
                            <input 
                              type="tel"
                              value={authPhoneNumber}
                              onChange={(e) => setAuthPhoneNumber(e.target.value)}
                              placeholder="+233 24 000 0000"
                              required
                              className="w-full pl-12 pr-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                            />
                          </div>
                        </div>
                        <div id="recaptcha-container"></div>
                        <button 
                          type="submit"
                          disabled={isAuthProcessing}
                          className="w-full bg-brand-900 text-white py-4 rounded-full font-bold hover:bg-brand-950 transition-all flex items-center justify-center gap-2 shadow-lg active:scale-95 disabled:opacity-50"
                        >
                          {isAuthProcessing ? <Loader2 className="animate-spin" size={20} /> : 'Send Code'}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyCode} className="space-y-4">
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase tracking-widest font-bold text-brand-400 ml-4">Verification Code</label>
                          <input 
                            type="text"
                            value={verificationCode}
                            onChange={(e) => setVerificationCode(e.target.value)}
                            placeholder="Enter 6-digit code"
                            required
                            className="w-full px-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all text-center text-2xl tracking-[0.5em]"
                          />
                        </div>
                        <button 
                          type="submit"
                          disabled={isAuthProcessing}
                          className="w-full bg-brand-600 text-white py-4 rounded-full font-bold hover:bg-brand-700 transition-all flex items-center justify-center gap-2 shadow-lg active:scale-95 disabled:opacity-50"
                        >
                          {isAuthProcessing ? <Loader2 className="animate-spin" size={20} /> : 'Verify & Sign In'}
                        </button>
                        <button 
                          type="button"
                          onClick={() => setConfirmationResult(null)}
                          className="w-full text-brand-500 text-xs font-bold uppercase tracking-widest hover:text-brand-700 transition-colors"
                        >
                          Change Number
                        </button>
                      </form>
                    )}
                  </div>
                ) : (
                  <div className="space-y-6">
                    <form onSubmit={handleEmailAuth} className="space-y-4">
                      {authMode === 'signup' && (
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase tracking-widest font-bold text-brand-400 ml-4">Full Name</label>
                          <div className="relative">
                            <User className="absolute left-5 top-1/2 -translate-y-1/2 text-brand-300" size={18} />
                            <input 
                              type="text"
                              value={displayName}
                              onChange={(e) => setDisplayName(e.target.value)}
                              placeholder="John Doe"
                              required
                              className="w-full pl-12 pr-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                            />
                          </div>
                        </div>
                      )}
                      <div className="space-y-2">
                        <label className="text-[10px] uppercase tracking-widest font-bold text-brand-400 ml-4">Email Address</label>
                        <div className="relative">
                          <Mail className="absolute left-5 top-1/2 -translate-y-1/2 text-brand-300" size={18} />
                          <input 
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                            required
                            className="w-full pl-12 pr-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] uppercase tracking-widest font-bold text-brand-400 ml-4">Password</label>
                        <div className="relative">
                          <Lock className="absolute left-5 top-1/2 -translate-y-1/2 text-brand-300" size={18} />
                          <input 
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            required
                            className="w-full pl-12 pr-6 py-4 rounded-2xl bg-brand-50 border border-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all"
                          />
                        </div>
                      </div>
                      <button 
                        type="submit"
                        disabled={isAuthProcessing}
                        className="w-full bg-brand-900 text-white py-4 rounded-full font-bold hover:bg-brand-950 transition-all flex items-center justify-center gap-2 shadow-lg active:scale-95 disabled:opacity-50"
                      >
                        {isAuthProcessing ? <Loader2 className="animate-spin" size={20} /> : (authMode === 'signup' ? 'Create Account' : 'Sign In')}
                      </button>

                      {authMode === 'signup' && (
                        <p className="text-center text-sm text-brand-500 mt-4">
                          Already have an account?{" "}
                          <button 
                            type="button"
                            onClick={() => setAuthMode('login')}
                            className="text-brand-600 font-bold hover:underline transition-all"
                          >
                            Sign In
                          </button>
                        </p>
                      )}
                    </form>

                    <div className="relative">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-brand-100"></div>
                      </div>
                      <div className="relative flex justify-center text-xs uppercase tracking-widest">
                        <span className="bg-white px-4 text-brand-300 font-bold">Or continue with</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-3">
                      <button 
                        onClick={handleGoogleLogin}
                        disabled={isAuthProcessing}
                        className="flex items-center justify-center p-4 rounded-2xl bg-brand-50 border border-brand-100 hover:bg-brand-100 transition-all active:scale-95 disabled:opacity-50"
                        title="Google"
                      >
                        <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={handleFacebookLogin}
                        disabled={isAuthProcessing}
                        className="flex items-center justify-center p-4 rounded-2xl bg-[#1877F2] text-white hover:opacity-90 transition-all active:scale-95 disabled:opacity-50"
                        title="Facebook"
                      >
                        <Facebook size={20} fill="currentColor" />
                      </button>
                      <button 
                        onClick={handleAppleLogin}
                        disabled={isAuthProcessing}
                        className="flex items-center justify-center p-4 rounded-2xl bg-black text-white hover:opacity-90 transition-all active:scale-95 disabled:opacity-50"
                        title="Apple"
                      >
                        <Apple size={20} fill="currentColor" />
                      </button>
                      <button 
                        onClick={() => setAuthMode('phone')}
                        disabled={isAuthProcessing}
                        className="flex items-center justify-center p-4 rounded-2xl bg-brand-600 text-white hover:bg-brand-700 transition-all active:scale-95 disabled:opacity-50"
                        title="Phone"
                      >
                        <Smartphone size={20} />
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-8 text-center pt-6 border-t border-brand-50">
                  <button 
                    onClick={() => {
                      setAuthMode(authMode === 'signup' ? 'login' : 'signup');
                      setConfirmationResult(null);
                    }}
                    className="text-sm font-medium text-brand-500 hover:text-brand-700 transition-colors"
                  >
                    {authMode === 'signup' ? (
                      <span>Already have an account? <span className="text-brand-600 font-bold">Sign In</span></span>
                    ) : authMode === 'phone' ? (
                      "Back to Email Login"
                    ) : (
                      <span>Don't have an account? <span className="text-brand-600 font-bold">Sign Up</span></span>
                    )}
                  </button>
                </div>
              </div>
              
              <button 
                onClick={() => setShowAuthModal(false)}
                className="absolute top-6 right-6 text-brand-400 hover:text-brand-600 transition-colors"
              >
                <X size={24} />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DIDIGOOD AI Chatbot */}
      {showFullSite && (
        <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[100] flex flex-col items-end">
        <AnimatePresence>
          {isChatOpen && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              className="bg-white rounded-[32px] shadow-2xl border border-brand-100 w-[calc(100vw-2rem)] sm:w-[380px] md:w-[420px] h-[450px] sm:h-[550px] max-h-[calc(100vh-8rem)] flex flex-col overflow-hidden mb-4"
            >
              {/* Chat Header */}
              <div className="bg-brand-600 p-5 sm:p-6 text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                    <Bot size={24} />
                  </div>
                  <div>
                    <h4 className="font-display font-bold text-lg leading-none">DIDIGOOD AI</h4>
                    <p className="text-brand-100 text-xs italic">Diet Assistant</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsChatOpen(false)}
                  className="hover:bg-white/10 p-2 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Chat Messages */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 custom-scrollbar">
                {chatMessages.map((msg, i) => (
                  <div 
                    key={i} 
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div className={`max-w-[85%] p-4 rounded-2xl text-sm leading-relaxed ${
                      msg.role === "user" 
                        ? "bg-brand-600 text-white rounded-tr-none shadow-sm" 
                        : "bg-brand-50 text-brand-900 rounded-tl-none border border-brand-100 shadow-sm"
                    }`}>
                      {msg.text}
                    </div>
                  </div>
                ))}
                {isChatLoading && (
                  <div className="flex justify-start">
                    <div className="bg-brand-50 text-brand-900 p-4 rounded-2xl rounded-tl-none border border-brand-100 flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin text-brand-600" />
                      <span className="text-xs font-medium italic">DIDIGOOD is thinking...</span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input */}
              <form 
                onSubmit={handleSendMessage}
                className="p-4 border-t border-brand-100 bg-brand-50/50 flex items-center gap-2"
              >
                <input 
                  type="text" 
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about your diet..."
                  className="flex-1 bg-white border border-brand-100 rounded-full px-5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 transition-all placeholder:text-brand-300"
                />
                <button 
                  type="submit"
                  disabled={!chatInput.trim() || isChatLoading}
                  className="w-11 h-11 bg-brand-600 text-white rounded-full flex items-center justify-center hover:bg-brand-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-brand-200 shrink-0"
                >
                  <Send size={18} />
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        <button 
          onClick={() => setIsChatOpen(!isChatOpen)}
          className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center shadow-2xl transition-all transform hover:scale-110 active:scale-95 ${
            isChatOpen ? "bg-white text-brand-600 border border-brand-100" : "bg-brand-600 text-white"
          }`}
        >
          {isChatOpen ? <Minimize2 size={24} /> : <Bot size={28} />}
          {!isChatOpen && (
            <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded-full animate-bounce">
              AI
            </span>
          )}
        </button>
      </div>
      )}
      </div>
    </ErrorBoundary>
  );
}
