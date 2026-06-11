/**
 * dex.ts
 *
 * Read-only PancakeSwap V2 quoting helper. Wraps the PancakeSwap V2 Router's
 * `getAmountsOut` and an ERC-20 token's `allowance`/`balanceOf` via ethers.
 * No transactions are built or sent.
 */

import { Contract, type JsonRpcProvider } from "ethers";

const ROUTER_ABI = [
  "function getAmountsOut(uint amountIn, address[] calldata path) view returns (uint[] memory amounts)",
];

const ERC20_ABI = [
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
];

/**
 * Read-only quoting against a PancakeSwap V2-compatible router.
 */
export class PancakeSwapQuoter {
  private readonly provider: JsonRpcProvider;
  private readonly router: Contract;

  constructor(provider: JsonRpcProvider, routerAddress: string) {
    this.provider = provider;
    this.router = new Contract(routerAddress, ROUTER_ABI, provider);
  }

  /**
   * Returns the expected output amount (in `tokenOut`'s smallest unit, as a
   * string) for swapping `amountIn` of `tokenIn` directly to `tokenOut` via
   * `router.getAmountsOut(amountIn, [tokenIn, tokenOut])`.
   */
  async getAmountsOut(tokenIn: string, tokenOut: string, amountIn: string): Promise<string> {
    const amounts = (await this.router.getAmountsOut(amountIn, [tokenIn, tokenOut])) as bigint[];
    const amountOut = amounts[amounts.length - 1];
    return amountOut.toString();
  }

  /**
   * Returns the slippage, as a percentage, between `expectedOut` and the
   * amount currently quoted by `getAmountsOut`. Positive values mean the
   * live quote is worse (lower) than `expectedOut`; negative values mean it
   * is better (higher).
   */
  async getSlippage(
    tokenIn: string,
    tokenOut: string,
    amountIn: string,
    expectedOut: string,
  ): Promise<number> {
    const actualOut = BigInt(await this.getAmountsOut(tokenIn, tokenOut, amountIn));
    const expected = BigInt(expectedOut);
    if (expected === 0n) return 0;
    const diff = expected - actualOut;
    return (Number(diff) / Number(expected)) * 100;
  }

  /** Returns the amount of `token` that `spender` is allowed to spend on behalf of `owner`. */
  async getAllowance(token: string, owner: string, spender: string): Promise<string> {
    const erc20 = new Contract(token, ERC20_ABI, this.provider);
    const allowance = (await erc20.allowance(owner, spender)) as bigint;
    return allowance.toString();
  }

  /** Returns `owner`'s balance of `token`, in `token`'s smallest unit. */
  async getBalance(token: string, owner: string): Promise<string> {
    const erc20 = new Contract(token, ERC20_ABI, this.provider);
    const balance = (await erc20.balanceOf(owner)) as bigint;
    return balance.toString();
  }
}
