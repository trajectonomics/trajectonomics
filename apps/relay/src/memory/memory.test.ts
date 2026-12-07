import { storageContract } from "../core/storage-contract"
import { createMemoryStorage } from "./index"

storageContract("memory", createMemoryStorage)
