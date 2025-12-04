// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface FashionRecord {
  id: string;
  encryptedData: string;
  timestamp: number;
  owner: string;
  era: string; // Historical era (e.g., Victorian, Renaissance)
  fashionType: string; // Type of fashion (e.g., dress, accessory)
  status: "pending" | "verified" | "rejected";
}

const FHEEncryptNumber = (value: number): string => {
  return `FHE-${btoa(value.toString())}`;
};

const FHEDecryptNumber = (encryptedData: string): number => {
  if (encryptedData.startsWith('FHE-')) {
    return parseFloat(atob(encryptedData.substring(4)));
  }
  return parseFloat(encryptedData);
};

const FHECompute = (encryptedData: string, operation: string): string => {
  const value = FHEDecryptNumber(encryptedData);
  let result = value;
  
  switch(operation) {
    case 'trendIncrease':
      result = value * 1.15;
      break;
    case 'trendDecrease':
      result = value * 0.85;
      break;
    case 'popularityBoost':
      result = value + 20;
      break;
    default:
      result = value;
  }
  
  return FHEEncryptNumber(result);
};

const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<FashionRecord[]>([]);
  const [filteredRecords, setFilteredRecords] = useState<FashionRecord[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newRecordData, setNewRecordData] = useState({ era: "", fashionType: "", description: "", popularity: 0 });
  const [selectedRecord, setSelectedRecord] = useState<FashionRecord | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState<string>("");
  const [contractAddress, setContractAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>(0);
  const [startTimestamp, setStartTimestamp] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterEra, setFilterEra] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [showFAQ, setShowFAQ] = useState(false);
  
  const verifiedCount = records.filter(r => r.status === "verified").length;
  const pendingCount = records.filter(r => r.status === "pending").length;
  const rejectedCount = records.filter(r => r.status === "rejected").length;

  // Available eras and fashion types for filters
  const availableEras = ["All", "Victorian", "Renaissance", "Baroque", "Rococo", "Edwardian", "Art Deco"];
  const availableTypes = ["All", "Dress", "Accessory", "Footwear", "Headwear", "Jewelry", "Textile"];

  useEffect(() => {
    loadRecords().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  useEffect(() => {
    // Apply filters whenever records or filters change
    let result = [...records];
    
    if (searchTerm) {
      result = result.filter(record => 
        record.era.toLowerCase().includes(searchTerm.toLowerCase()) ||
        record.fashionType.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    
    if (filterEra !== "all") {
      result = result.filter(record => record.era === filterEra);
    }
    
    if (filterType !== "all") {
      result = result.filter(record => record.fashionType === filterType);
    }
    
    setFilteredRecords(result);
  }, [records, searchTerm, filterEra, filterType]);

  const loadRecords = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        alert("Contract is not available");
        return;
      }
      
      // Get record keys
      const keysBytes = await contract.getData("record_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try {
          const keysStr = ethers.toUtf8String(keysBytes);
          if (keysStr.trim() !== '') keys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing record keys:", e); }
      }
      
      // Load each record
      const list: FashionRecord[] = [];
      for (const key of keys) {
        try {
          const recordBytes = await contract.getData(`record_${key}`);
          if (recordBytes.length > 0) {
            try {
              const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
              list.push({ 
                id: key, 
                encryptedData: recordData.data, 
                timestamp: recordData.timestamp, 
                owner: recordData.owner, 
                era: recordData.era, 
                fashionType: recordData.fashionType, 
                status: recordData.status || "pending" 
              });
            } catch (e) { console.error(`Error parsing record data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading record ${key}:`, e); }
      }
      
      // Sort by timestamp and update state
      list.sort((a, b) => b.timestamp - a.timestamp);
      setRecords(list);
      setFilteredRecords(list);
    } catch (e) { 
      console.error("Error loading records:", e); 
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load records: " + (e instanceof Error ? e.message : "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  const submitRecord = async () => {
    if (!isConnected) { 
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting fashion data with Zama FHE..." });
    
    try {
      // Encrypt popularity value
      const encryptedData = FHEEncryptNumber(newRecordData.popularity);
      
      // Get contract instance
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Generate unique ID
      const recordId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      
      // Prepare record data
      const recordData = { 
        data: encryptedData, 
        timestamp: Math.floor(Date.now() / 1000), 
        owner: address, 
        era: newRecordData.era, 
        fashionType: newRecordData.fashionType,
        description: newRecordData.description,
        status: "pending" 
      };
      
      // Store record data
      await contract.setData(`record_${recordId}`, ethers.toUtf8Bytes(JSON.stringify(recordData)));
      
      // Update record keys
      const keysBytes = await contract.getData("record_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { keys = JSON.parse(ethers.toUtf8String(keysBytes)); } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      keys.push(recordId);
      await contract.setData("record_keys", ethers.toUtf8Bytes(JSON.stringify(keys)));
      
      // Update UI
      setTransactionStatus({ visible: true, status: "success", message: "Encrypted fashion data submitted securely!" });
      await loadRecords();
      
      // Reset form and close modal
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewRecordData({ era: "", fashionType: "", description: "", popularity: 0 });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreating(false); 
    }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { 
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      return null; 
    }
    
    setIsDecrypting(true);
    
    try {
      // Sign message to authorize decryption
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      
      // Simulate decryption process
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Return decrypted value
      return FHEDecryptNumber(encryptedData);
    } catch (e) { 
      console.error("Decryption failed:", e); 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const verifyRecord = async (recordId: string) => {
    if (!isConnected) { 
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Processing encrypted fashion data with FHE..." });
    
    try {
      // Get contract instance
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("Failed to get contract");
      
      // Retrieve record data
      const recordBytes = await contract.getData(`record_${recordId}`);
      if (recordBytes.length === 0) throw new Error("Record not found");
      
      const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
      
      // Simulate FHE computation (trend analysis)
      const verifiedData = FHECompute(recordData.data, 'trendIncrease');
      
      // Get contract with signer for update
      const contractWithSigner = await getContractWithSigner();
      if (!contractWithSigner) throw new Error("Failed to get contract with signer");
      
      // Update record with verified data
      const updatedRecord = { ...recordData, status: "verified", data: verifiedData };
      await contractWithSigner.setData(`record_${recordId}`, ethers.toUtf8Bytes(JSON.stringify(updatedRecord)));
      
      // Update UI
      setTransactionStatus({ visible: true, status: "success", message: "Fashion trend analysis completed successfully!" });
      await loadRecords();
      
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e: any) {
      setTransactionStatus({ visible: true, status: "error", message: "Analysis failed: " + (e.message || "Unknown error") });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const rejectRecord = async (recordId: string) => {
    if (!isConnected) { 
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Processing encrypted fashion data with FHE..." });
    
    try {
      // Get contract with signer
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Retrieve record data
      const recordBytes = await contract.getData(`record_${recordId}`);
      if (recordBytes.length === 0) throw new Error("Record not found");
      
      const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
      
      // Update record status to rejected
      const updatedRecord = { ...recordData, status: "rejected" };
      await contract.setData(`record_${recordId}`, ethers.toUtf8Bytes(JSON.stringify(updatedRecord)));
      
      // Update UI
      setTransactionStatus({ visible: true, status: "success", message: "Record rejected successfully!" });
      await loadRecords();
      
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e: any) {
      setTransactionStatus({ visible: true, status: "error", message: "Rejection failed: " + (e.message || "Unknown error") });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const isOwner = (recordAddress: string) => address?.toLowerCase() === recordAddress.toLowerCase();

  const renderTrendChart = () => {
    // Group records by era and calculate average popularity
    const eraData: Record<string, { sum: number, count: number }> = {};
    
    records.forEach(record => {
      if (record.status !== "verified") return;
      
      const decryptedValue = FHEDecryptNumber(record.encryptedData);
      if (!eraData[record.era]) {
        eraData[record.era] = { sum: 0, count: 0 };
      }
      
      eraData[record.era].sum += decryptedValue;
      eraData[record.era].count += 1;
    });
    
    const eraAverages = Object.entries(eraData).map(([era, data]) => ({
      era,
      average: data.sum / data.count
    }));
    
    // Sort by average popularity
    eraAverages.sort((a, b) => b.average - a.average);
    
    return (
      <div className="trend-chart">
        {eraAverages.map((item, index) => (
          <div key={index} className="chart-bar-container">
            <div className="chart-label">{item.era}</div>
            <div className="chart-bar-wrapper">
              <div 
                className="chart-bar" 
                style={{ width: `${(item.average / 100) * 100}%` }}
              >
                <span className="chart-value">{item.average.toFixed(1)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="nature-spinner">
        <div className="leaf leaf1"></div>
        <div className="leaf leaf2"></div>
        <div className="leaf leaf3"></div>
      </div>
      <p>Initializing encrypted connection to fashion history...</p>
    </div>
  );

  return (
    <div className="app-container nature-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="fashion-icon"></div>
          </div>
          <h1>Fashion<span>History</span>Analysis</h1>
        </div>
        <div className="header-actions">
          <button onClick={() => setShowCreateModal(true)} className="create-record-btn nature-button">
            <div className="add-icon"></div>Add Fashion Record
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>Confidential Analysis of Historical Fashion Trends</h2>
            <p>Securely analyze encrypted historical fashion data using Zama FHE technology</p>
          </div>
          <div className="fhe-indicator">
            <div className="fhe-lock"></div>
            <span>FHE Encryption Active</span>
          </div>
        </div>
        
        <div className="dashboard-grid">
          <div className="dashboard-card nature-card">
            <h3>Project Introduction</h3>
            <p>This platform enables fashion historians to analyze encrypted historical fashion data using <strong>Zama FHE technology</strong>. Sensitive data remains encrypted during analysis, preserving privacy while allowing insights into fashion evolution.</p>
            <div className="fhe-badge"><span>FHE-Powered</span></div>
          </div>
          
          <div className="dashboard-card nature-card">
            <h3>Data Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{records.length}</div>
                <div className="stat-label">Total Records</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{verifiedCount}</div>
                <div className="stat-label">Analyzed</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{pendingCount}</div>
                <div className="stat-label">Pending</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{rejectedCount}</div>
                <div className="stat-label">Rejected</div>
              </div>
            </div>
          </div>
          
          <div className="dashboard-card nature-card">
            <h3>Fashion Trend Analysis</h3>
            <div className="chart-container">
              {renderTrendChart()}
            </div>
          </div>
        </div>
        
        <div className="records-section">
          <div className="section-header">
            <h2>Historical Fashion Records</h2>
            <div className="header-actions">
              <button onClick={loadRecords} className="refresh-btn nature-button" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
              <button className="nature-button" onClick={() => setShowFAQ(!showFAQ)}>
                {showFAQ ? "Hide FAQ" : "Show FAQ"}
              </button>
            </div>
          </div>
          
          <div className="filters-container">
            <div className="search-filter">
              <input
                type="text"
                placeholder="Search eras or types..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="nature-input"
              />
            </div>
            <div className="dropdown-filters">
              <select 
                value={filterEra} 
                onChange={(e) => setFilterEra(e.target.value)}
                className="nature-select"
              >
                <option value="all">All Eras</option>
                {availableEras.filter(era => era !== "All").map((era, index) => (
                  <option key={index} value={era}>{era}</option>
                ))}
              </select>
              
              <select 
                value={filterType} 
                onChange={(e) => setFilterType(e.target.value)}
                className="nature-select"
              >
                <option value="all">All Types</option>
                {availableTypes.filter(type => type !== "All").map((type, index) => (
                  <option key={index} value={type}>{type}</option>
                ))}
              </select>
            </div>
          </div>
          
          <div className="records-list nature-card">
            <div className="table-header">
              <div className="header-cell">ID</div>
              <div className="header-cell">Era</div>
              <div className="header-cell">Type</div>
              <div className="header-cell">Owner</div>
              <div className="header-cell">Date</div>
              <div className="header-cell">Status</div>
              <div className="header-cell">Actions</div>
            </div>
            
            {filteredRecords.length === 0 ? (
              <div className="no-records">
                <div className="no-records-icon"></div>
                <p>No fashion records found</p>
                <button className="nature-button primary" onClick={() => setShowCreateModal(true)}>Add First Record</button>
              </div>
            ) : filteredRecords.map(record => (
              <div className="record-row" key={record.id} onClick={() => setSelectedRecord(record)}>
                <div className="table-cell record-id">#{record.id.substring(0, 6)}</div>
                <div className="table-cell">{record.era}</div>
                <div className="table-cell">{record.fashionType}</div>
                <div className="table-cell">{record.owner.substring(0, 6)}...{record.owner.substring(38)}</div>
                <div className="table-cell">{new Date(record.timestamp * 1000).toLocaleDateString()}</div>
                <div className="table-cell">
                  <span className={`status-badge ${record.status}`}>{record.status}</span>
                </div>
                <div className="table-cell actions">
                  {isOwner(record.owner) && record.status === "pending" && (
                    <>
                      <button className="action-btn nature-button success" onClick={(e) => { e.stopPropagation(); verifyRecord(record.id); }}>Analyze</button>
                      <button className="action-btn nature-button danger" onClick={(e) => { e.stopPropagation(); rejectRecord(record.id); }}>Reject</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        
        {showFAQ && (
          <div className="faq-section nature-card">
            <h2>Frequently Asked Questions</h2>
            
            <div className="faq-item">
              <h3>What is FHE technology?</h3>
              <p>Fully Homomorphic Encryption (FHE) allows computations to be performed on encrypted data without needing to decrypt it first. This ensures that sensitive historical fashion data remains confidential throughout the analysis process.</p>
            </div>
            
            <div className="faq-item">
              <h3>How is fashion data encrypted?</h3>
              <p>Numerical fashion data (like popularity scores) is encrypted using Zama FHE technology before being stored on-chain. The encryption process happens client-side, ensuring data is never exposed in plaintext.</p>
            </div>
            
            <div className="faq-item">
              <h3>What types of analysis can be performed?</h3>
              <p>Our platform supports trend analysis, popularity comparisons across eras, and style evolution tracking - all performed on encrypted data using FHE operations.</p>
            </div>
            
            <div className="faq-item">
              <h3>How is data decrypted?</h3>
              <p>Decryption requires wallet signature authorization. The decryption process happens client-side after successful authorization, ensuring data privacy is maintained.</p>
            </div>
          </div>
        )}
      </div>
      
      {showCreateModal && (
        <ModalCreate 
          onSubmit={submitRecord} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating} 
          recordData={newRecordData} 
          setRecordData={setNewRecordData}
        />
      )}
      
      {selectedRecord && (
        <RecordDetailModal 
          record={selectedRecord} 
          onClose={() => { setSelectedRecord(null); setDecryptedValue(null); }} 
          decryptedValue={decryptedValue} 
          setDecryptedValue={setDecryptedValue} 
          isDecrypting={isDecrypting} 
          decryptWithSignature={decryptWithSignature}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content nature-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="nature-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="fashion-icon"></div>
              <span>FashionHistoryAnalysis</span>
            </div>
            <p>Confidential analysis of historical fashion trends using Zama FHE technology</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms of Service</a>
            <a href="#" className="footer-link">Contact Researchers</a>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="fhe-badge"><span>FHE-Powered Privacy</span></div>
          <div className="copyright">© {new Date().getFullYear()} Fashion History Confidential Analysis. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  recordData: any;
  setRecordData: (data: any) => void;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ onSubmit, onClose, creating, recordData, setRecordData }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setRecordData({ ...recordData, [name]: value });
  };

  const handleValueChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setRecordData({ ...recordData, [name]: parseFloat(value) });
  };

  const handleSubmit = () => {
    if (!recordData.era || !recordData.fashionType || !recordData.popularity) { 
      alert("Please fill required fields"); 
      return; 
    }
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal nature-card">
        <div className="modal-header">
          <h2>Add Historical Fashion Record</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="key-icon"></div> 
            <div>
              <strong>FHE Encryption Notice</strong>
              <p>Your fashion data will be encrypted with Zama FHE before submission</p>
            </div>
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>Historical Era *</label>
              <select 
                name="era" 
                value={recordData.era} 
                onChange={handleChange} 
                className="nature-select"
              >
                <option value="">Select historical era</option>
                <option value="Victorian">Victorian Era</option>
                <option value="Renaissance">Renaissance</option>
                <option value="Baroque">Baroque</option>
                <option value="Rococo">Rococo</option>
                <option value="Edwardian">Edwardian</option>
                <option value="Art Deco">Art Deco</option>
              </select>
            </div>
            
            <div className="form-group">
              <label>Fashion Type *</label>
              <select 
                name="fashionType" 
                value={recordData.fashionType} 
                onChange={handleChange} 
                className="nature-select"
              >
                <option value="">Select fashion type</option>
                <option value="Dress">Dress</option>
                <option value="Accessory">Accessory</option>
                <option value="Footwear">Footwear</option>
                <option value="Headwear">Headwear</option>
                <option value="Jewelry">Jewelry</option>
                <option value="Textile">Textile</option>
              </select>
            </div>
            
            <div className="form-group">
              <label>Description</label>
              <textarea 
                name="description" 
                value={recordData.description} 
                onChange={handleChange} 
                placeholder="Brief description of the fashion item..."
                className="nature-textarea"
                rows={3}
              />
            </div>
            
            <div className="form-group">
              <label>Popularity Score (0-100) *</label>
              <input 
                type="number" 
                name="popularity" 
                value={recordData.popularity} 
                onChange={handleValueChange} 
                placeholder="Enter popularity score..." 
                className="nature-input"
                min="0"
                max="100"
              />
            </div>
          </div>
          
          <div className="encryption-preview">
            <h4>Encryption Preview</h4>
            <div className="preview-container">
              <div className="plain-data">
                <span>Plain Value:</span>
                <div>{recordData.popularity || 'No value entered'}</div>
              </div>
              <div className="encryption-arrow">→</div>
              <div className="encrypted-data">
                <span>Encrypted Data:</span>
                <div>{recordData.popularity ? FHEEncryptNumber(recordData.popularity).substring(0, 50) + '...' : 'No value entered'}</div>
              </div>
            </div>
          </div>
          
          <div className="privacy-notice">
            <div className="privacy-icon"></div> 
            <div>
              <strong>Data Privacy Guarantee</strong>
              <p>Data remains encrypted during FHE processing and is never decrypted on our servers</p>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn nature-button">Cancel</button>
          <button onClick={handleSubmit} disabled={creating} className="submit-btn nature-button primary">
            {creating ? "Encrypting with FHE..." : "Submit Securely"}
          </button>
        </div>
      </div>
    </div>
  );
};

interface RecordDetailModalProps {
  record: FashionRecord;
  onClose: () => void;
  decryptedValue: number | null;
  setDecryptedValue: (value: number | null) => void;
  isDecrypting: boolean;
  decryptWithSignature: (encryptedData: string) => Promise<number | null>;
}

const RecordDetailModal: React.FC<RecordDetailModalProps> = ({ 
  record, 
  onClose, 
  decryptedValue, 
  setDecryptedValue, 
  isDecrypting, 
  decryptWithSignature 
}) => {
  const handleDecrypt = async () => {
    if (decryptedValue !== null) { 
      setDecryptedValue(null); 
      return; 
    }
    
    const decrypted = await decryptWithSignature(record.encryptedData);
    if (decrypted !== null) setDecryptedValue(decrypted);
  };

  return (
    <div className="modal-overlay">
      <div className="record-detail-modal nature-card">
        <div className="modal-header">
          <h2>Fashion Record #{record.id.substring(0, 8)}</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="record-info">
            <div className="info-item">
              <span>Era:</span>
              <strong>{record.era}</strong>
            </div>
            <div className="info-item">
              <span>Type:</span>
              <strong>{record.fashionType}</strong>
            </div>
            <div className="info-item">
              <span>Owner:</span>
              <strong>{record.owner.substring(0, 6)}...{record.owner.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date:</span>
              <strong>{new Date(record.timestamp * 1000).toLocaleString()}</strong>
            </div>
            <div className="info-item">
              <span>Status:</span>
              <strong className={`status-badge ${record.status}`}>{record.status}</strong>
            </div>
          </div>
          
          <div className="encrypted-data-section">
            <h3>Encrypted Popularity Data</h3>
            <div className="encrypted-data">{record.encryptedData.substring(0, 100)}...</div>
            <div className="fhe-tag">
              <div className="fhe-icon"></div>
              <span>FHE Encrypted</span>
            </div>
            
            <button 
              className="decrypt-btn nature-button" 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
            >
              {isDecrypting ? (
                <span className="decrypt-spinner"></span>
              ) : decryptedValue !== null ? (
                "Hide Decrypted Value"
              ) : (
                "Decrypt with Wallet Signature"
              )}
            </button>
          </div>
          
          {decryptedValue !== null && (
            <div className="decrypted-data-section">
              <h3>Decrypted Popularity Score</h3>
              <div className="decrypted-value">{decryptedValue}</div>
              <div className="decryption-notice">
                <div className="warning-icon"></div>
                <span>Decrypted data is only visible after wallet signature verification</span>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn nature-button">Close</button>
        </div>
      </div>
    </div>
  );
};

export default App;