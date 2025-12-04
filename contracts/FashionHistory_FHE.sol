// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FashionHistory_FHE is SepoliaConfig {
    struct EncryptedFashionItem {
        uint256 itemId;
        euint32 encryptedEra;          // Encrypted historical era
        euint32 encryptedStyleType;    // Encrypted fashion style category
        euint32 encryptedMaterial;     // Encrypted material type
        euint32 encryptedPopularity;   // Encrypted popularity score
        uint256 timestamp;
    }
    
    struct DecryptedFashionItem {
        uint256 era;
        uint256 styleType;
        uint256 material;
        uint256 popularity;
        bool isRevealed;
    }

    uint256 public itemCount;
    mapping(uint256 => EncryptedFashionItem) public encryptedItems;
    mapping(uint256 => DecryptedFashionItem) public decryptedItems;
    
    mapping(uint256 => euint32) private encryptedEraStats;
    uint256[] private eraList;
    
    mapping(uint256 => uint256) private requestToItemId;
    
    event ItemSubmitted(uint256 indexed itemId, uint256 timestamp);
    event DecryptionRequested(uint256 indexed itemId);
    event ItemDecrypted(uint256 indexed itemId);
    event TrendAnalysisComplete(uint256 indexed era);
    
    modifier onlyResearcher(uint256 itemId) {
        _;
    }
    
    function submitEncryptedItem(
        euint32 encryptedEra,
        euint32 encryptedStyleType,
        euint32 encryptedMaterial,
        euint32 encryptedPopularity
    ) public {
        itemCount += 1;
        uint256 newId = itemCount;
        
        encryptedItems[newId] = EncryptedFashionItem({
            itemId: newId,
            encryptedEra: encryptedEra,
            encryptedStyleType: encryptedStyleType,
            encryptedMaterial: encryptedMaterial,
            encryptedPopularity: encryptedPopularity,
            timestamp: block.timestamp
        });
        
        decryptedItems[newId] = DecryptedFashionItem({
            era: 0,
            styleType: 0,
            material: 0,
            popularity: 0,
            isRevealed: false
        });
        
        emit ItemSubmitted(newId, block.timestamp);
    }
    
    function analyzeTrends(uint256 era) public returns (euint32) {
        euint32 eraScore = FHE.asEuint32(0);
        uint256 itemCounter = 0;
        
        for (uint256 i = 1; i <= itemCount; i++) {
            ebool isEraMatch = FHE.eq(
                encryptedItems[i].encryptedEra,
                FHE.asEuint32(uint32(era))
            );
            
            euint32 weightedPopularity = FHE.mul(
                encryptedItems[i].encryptedPopularity,
                FHE.cast(isEraMatch)
            );
            
            eraScore = FHE.add(eraScore, weightedPopularity);
            itemCounter += FHE.decrypt(FHE.cast(isEraMatch));
        }
        
        encryptedEraStats[era] = FHE.div(
            eraScore,
            FHE.asEuint32(uint32(itemCounter > 0 ? itemCounter : 1))
        );
        
        emit TrendAnalysisComplete(era);
        
        return encryptedEraStats[era];
    }
    
    function requestItemDecryption(uint256 itemId) public onlyResearcher(itemId) {
        EncryptedFashionItem storage item = encryptedItems[itemId];
        require(!decryptedItems[itemId].isRevealed, "Already decrypted");
        
        bytes32[] memory ciphertexts = new bytes32[](4);
        ciphertexts[0] = FHE.toBytes32(item.encryptedEra);
        ciphertexts[1] = FHE.toBytes32(item.encryptedStyleType);
        ciphertexts[2] = FHE.toBytes32(item.encryptedMaterial);
        ciphertexts[3] = FHE.toBytes32(item.encryptedPopularity);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptItem.selector);
        requestToItemId[reqId] = itemId;
        
        emit DecryptionRequested(itemId);
    }
    
    function decryptItem(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 itemId = requestToItemId[requestId];
        require(itemId != 0, "Invalid request");
        
        EncryptedFashionItem storage eItem = encryptedItems[itemId];
        DecryptedFashionItem storage dItem = decryptedItems[itemId];
        require(!dItem.isRevealed, "Already decrypted");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        uint32[] memory results = abi.decode(cleartexts, (uint32[]));
        
        dItem.era = results[0];
        dItem.styleType = results[1];
        dItem.material = results[2];
        dItem.popularity = results[3];
        dItem.isRevealed = true;
        
        if (!contains(eraList, dItem.era)) {
            eraList.push(dItem.era);
        }
        
        emit ItemDecrypted(itemId);
    }
    
    function compareStyles(
        uint256 itemId1,
        uint256 itemId2
    ) public view returns (ebool) {
        EncryptedFashionItem storage i1 = encryptedItems[itemId1];
        EncryptedFashionItem storage i2 = encryptedItems[itemId2];
        
        return FHE.gt(i1.encryptedPopularity, i2.encryptedPopularity);
    }
    
    function calculateEraTransition(
        uint256 fromEra,
        uint256 toEra
    ) public view returns (euint32) {
        euint32 fromScore = encryptedEraStats[fromEra];
        euint32 toScore = encryptedEraStats[toEra];
        
        return FHE.sub(toScore, fromScore);
    }
    
    function getDecryptedItem(uint256 itemId) public view returns (
        uint256 era,
        uint256 styleType,
        uint256 material,
        uint256 popularity,
        bool isRevealed
    ) {
        DecryptedFashionItem storage d = decryptedItems[itemId];
        return (d.era, d.styleType, d.material, d.popularity, d.isRevealed);
    }
    
    function getEncryptedEraStats(uint256 era) public view returns (euint32) {
        return encryptedEraStats[era];
    }
    
    function contains(uint256[] memory array, uint256 value) private pure returns (bool) {
        for (uint i = 0; i < array.length; i++) {
            if (array[i] == value) {
                return true;
            }
        }
        return false;
    }
    
    function calculateMaterialPrevalence(
        euint32 materialType
    ) public view returns (euint32) {
        euint32 count = FHE.asEuint32(0);
        for (uint256 i = 1; i <= itemCount; i++) {
            ebool match = FHE.eq(encryptedItems[i].encryptedMaterial, materialType);
            count = FHE.add(count, FHE.cast(match));
        }
        return count;
    }
    
    function detectStyleCorrelation(
        euint32 style1,
        euint32 style2
    ) public view returns (euint32) {
        euint32 correlation = FHE.asEuint32(0);
        for (uint256 i = 1; i <= itemCount; i++) {
            ebool bothStyles = FHE.and(
                FHE.eq(encryptedItems[i].encryptedStyleType, style1),
                FHE.eq(encryptedItems[i].encryptedStyleType, style2)
            );
            correlation = FHE.add(correlation, FHE.cast(bothStyles));
        }
        return correlation;
    }
}